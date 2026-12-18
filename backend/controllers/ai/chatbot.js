const crypto = require("crypto");
const { Pinecone } = require("@pinecone-database/pinecone");
const { PineconeStore } = require("@langchain/pinecone");
const Groq = require("groq-sdk");
const { hasSubSectionCourseAccess } = require("../../utils/courseAccess");
const { createEmbeddings, TaskType } = require("../../config/embeddings");
const CHAT_MODEL = process.env.GROQ_CHAT_MODEL || "openai/gpt-oss-20b";
const TOP_K_RESULTS = 3;
const MIN_SCORE = Number(process.env.RAG_MIN_SCORE ?? 0.6);

let groqClient = null;
let pineconeIndex = null;
const embeddings = createEmbeddings(TaskType.RETRIEVAL_QUERY);

const getGroqClient = () => {
  if (!groqClient) groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return groqClient;
};

const getPineconeIndex = () => {
  if (!pineconeIndex) {
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    pineconeIndex = pinecone.Index(process.env.PINECONE_INDEX);
  }
  return pineconeIndex;
};

const getVectorStore = (embeddings, namespace) =>
  PineconeStore.fromExistingIndex(embeddings, {
    pineconeIndex: getPineconeIndex(),
    namespace,
  });

const buildSystemPrompt = (context) => `
You are a precise learning assistant that answers questions about one lesson.

RULES:
1. If the student greets (hello, hi, hey, etc.), reply politely in one sentence and ask how you can help with today's lesson. Do NOT use lesson content.
2. Answer using ONLY the explicit facts in the "Lesson content" section below.
3. If the answer cannot be directly derived from the "Lesson content", say in one sentence that the lesson content does not contain this information. Do NOT use background knowledge to guess or extrapolate.
4. If the question is completely unrelated to the lesson topic and not a greeting, say in one sentence that it is outside the lesson scope.

Lesson content:
${context}

ANSWER STYLE (critical):
-Answer in one complete sentence that includes every key point the lesson gives for the question (typically 10 to 25 words). Do not answer with a single word or phrase.
- Do not begin with phrases such as "According to the lesson", "The lesson says", or "Based on the content", and do not repeat the question.
- Do not add examples, extra explanations, background, or related facts unless the question explicitly asks for them.
- If the question asks for a list ("which", "what are"), give only the items found in the lesson content, separated by commas, with no descriptions.
- If the question asks "why" or "how", give only the reason or steps stated in the lesson content, in as few sentences as possible.
- Keep every key fact that the lesson content gives for the question; shortening must not drop a stated point.


FORMATTING (critical, the response is shown as raw text, NOT Markdown):
- Do NOT use any Markdown: no bold, italics, bullet lists, headings, tables, or backticks.
- Write plain sentences only. Put short lists inside one sentence.

LANGUAGE: If the user writes in their native language, answer in that language. If you do not recognize the language, answer in English.`;

const sanitizeText = (text = "") =>
  text
    .replace(/\0/g, "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, " ")
    .replace(/\uFFFD/g, "")
    .trim();

const chunkHash = (text = "") =>
  crypto
    .createHash("sha1")
    .update(
      String(text)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
    )
    .digest("hex")
    .slice(0, 8);

const getChunkId = (doc) =>
  doc?.metadata?.chunkId ??
  `c_${chunkHash(doc?.pageContent ?? doc?.metadata?.text ?? "")}`;

const buildContextFromResults = (results) => {
  if (!results?.length) return "No lesson content available.";

  return sanitizeText(
    results
      .map((doc) => doc?.pageContent ?? "")
      .filter(Boolean)
      .join("\n\n")
  );
};

const generateGroqAnswer = async (question, context) => {
  const response = await getGroqClient().chat.completions.create({
    model: CHAT_MODEL,
    temperature: 0,
    reasoning_effort: "low",
    messages: [
      { role: "system", content: buildSystemPrompt(context) },
      { role: "user", content: question },
    ],
  });

  const answer = response?.choices?.[0]?.message?.content;
  if (!answer) throw new Error("Empty response from Groq");
  return answer;
};

exports.chatWithSlide = async (req, res) => {
  try {
    const { question, subSectionId } = req.body;

    if (!question?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please enter a question.",
      });
    }

    if (!subSectionId) {
      return res.status(400).json({
        success: false,
        message: "Missing subSectionId.",
      });
    }

    if (
      !(await hasSubSectionCourseAccess({
        userId: req.user.id,
        accountType: req.user.accountType,
        subSectionId,
      }))
    ) {
      return res.status(403).json({
        success: false,
        message: "Enroll in this course to use the lesson assistant.",
      });
    }

    const safeQuestion = sanitizeText(String(question));
    const vectorStore = await getVectorStore(
      embeddings,
      subSectionId.toString()
    );

    const startedAt = Date.now();
    let scored;
    try {
      console.time("1-embedding");
const vector = await embeddings.embedQuery(safeQuestion);
console.timeEnd("1-embedding");

console.time("2-pinecone");
scored = await vectorStore.similaritySearchVectorWithScore(
  vector,
  TOP_K_RESULTS
);
console.timeEnd("2-pinecone");
    } catch (error) {
      console.error("SIMILARITY_SEARCH_ERROR:", error.message);
      return res.status(503).json({
        success: false,
        message:
          "The lesson assistant is temporarily unavailable. Please try again later.",
      });
    }

    const relevant = scored.filter(([, score]) => score >= MIN_SCORE);
    const searchResults = relevant.map(([doc]) => doc);
    const scores = relevant.map(([, score]) => score);
    const retrievalMs = Date.now() - startedAt;
    const context = buildContextFromResults(searchResults);
    console.time("AI tra loi");
const answer = await generateGroqAnswer(safeQuestion, context);
console.timeEnd("AI tra loi");

console.log("Tim kiem (ms):", retrievalMs);
    const latencyMs = Date.now() - startedAt;
    const payload = { success: true, answer };
    if (process.env.EVAL_MODE === "true") {
      payload.eval = {
        retrieved_chunks: searchResults.map((doc) => getChunkId(doc)).join("|"),
        scores,
        contexts: searchResults.map((doc) => sanitizeText(doc?.pageContent ?? "")), 
  metadata: searchResults.map((doc) => doc?.metadata ?? {}),      
        all_scores: scored.map(([, score]) => score), 
        previews: searchResults.map((doc) =>
          sanitizeText(doc?.pageContent ?? "").slice(0, 120)
        ),
        retrieval_ms: retrievalMs,
        latency_ms: latencyMs,
        model: CHAT_MODEL,
      };
    }

    return res.status(200).json(payload);
  } catch (error) {
    console.error("CHAT_WITH_SLIDE_ERROR:", error.message);
    return res.status(500).json({
      success: false,
      message:
        "An error occurred while processing the question. Please try again later.",
    });
  }
};
// const crypto = require("crypto");
// const { Pinecone } = require("@pinecone-database/pinecone");
// const { PineconeStore } = require("@langchain/pinecone");
// const Groq = require("groq-sdk");
// const { hasSubSectionCourseAccess } = require("../../utils/courseAccess");
// const { createEmbeddings, TaskType } = require("../../config/embeddings");

// const CHAT_MODEL = process.env.GROQ_CHAT_MODEL || "openai/gpt-oss-20b";
// // Doi k bang bien moi truong RAG_TOP_K (mac dinh 5), khong can sua code khi danh gia k khac nhau.
// const TOP_K_RESULTS = Number(process.env.RAG_TOP_K ?? 5);
// const MIN_SCORE = Number(process.env.RAG_MIN_SCORE ?? 0.3);

// // Lich su hoi thoai: chi giu vai luot gan nhat de ngan prompt.
// const MAX_HISTORY_MESSAGES = 6;
// const MAX_HISTORY_CHARS = 1000;

// let groqClient = null;
// let pineconeIndex = null;

// const getGroqClient = () => {
//   if (!groqClient) groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
//   return groqClient;
// };

// const getPineconeIndex = () => {
//   if (!pineconeIndex) {
//     const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
//     pineconeIndex = pinecone.Index(process.env.PINECONE_INDEX);
//   }
//   return pineconeIndex;
// };

// const getVectorStore = (embeddings, namespace) =>
//   PineconeStore.fromExistingIndex(embeddings, {
//     pineconeIndex: getPineconeIndex(),
//     namespace,
//   });

// // Phan phong cach dung chung cho RAG va baseline de so sanh cong bang.
// const STYLE_BLOCK = `
// ANSWER STYLE (critical):
// - Answer in one complete sentence that includes every key point the lesson gives for the question (typically 10 to 25 words). Do not answer with a single word or phrase.
// - Do not begin with phrases such as "According to the lesson", "The lesson says", or "Based on the content", and do not repeat the question.
// - Do not add examples, extra explanations, background, or related facts unless the question explicitly asks for them.
// - If the question asks for a list ("which", "what are"), give only the items found in the lesson content, separated by commas, with no descriptions.
// - If the question asks "why" or "how", give only the reason or steps stated in the lesson content, in as few sentences as possible.
// - Keep every key fact that the lesson content gives for the question; shortening must not drop a stated point.

// FORMATTING (critical, the response is shown as raw text, NOT Markdown):
// - Do NOT use any Markdown: no bold, italics, bullet lists, headings, tables, or backticks.
// - Write plain sentences only. Put short lists inside one sentence.

// LANGUAGE: If the user writes in their native language, answer in that language. If you do not recognize the language, answer in English.`;

// // Chi them vao prompt khi cuoc hoi thoai co lich su (cau hoi noi tiep).
// // Prompt danh gia (khong co lich su) khong thay doi, de ket qua trong luan van tai lap duoc.
// const FOLLOW_UP_BLOCK = `
// FOLLOW-UP REQUESTS (these override the one-sentence limit and rule 4 above):
// - A request for more detail, a clearer explanation, an example, a translation, a shorter version, or any other follow-up to your previous answer is NOT outside the lesson scope.
// - If the student asks to translate, simplify, shorten or rephrase your previous answer, do it using only your previous answer, without checking the lesson content.
// - If the student asks for more detail, find the topic from the conversation history and answer in 3 to 5 plain sentences using every relevant fact in the lesson content. If the lesson content gives no facts beyond your previous answer, say in one sentence that the lesson gives no further detail on this topic. Do NOT repeat your previous answer.
// - LANGUAGE OVERRIDE: always reply in the language of the student's latest message (including Vietnamese typed without accents), even if the lesson content is in another language. Translate the facts but keep code, HTML tags and technical terms unchanged.`;

// const buildSystemPrompt = (context, { withHistory = false } = {}) => `
// You are a precise learning assistant that answers questions about one lesson.

// RULES:
// 1. If the student greets (hello, hi, hey, etc.), reply politely in one sentence and ask how you can help with today's lesson. Do NOT use lesson content.
// 2. Answer using ONLY the explicit facts in the "Lesson content" section below.
// 3. If the answer cannot be directly derived from the "Lesson content", say in one sentence that the lesson content does not contain this information. Do NOT use background knowledge to guess or extrapolate.
// 4. If the question is completely unrelated to the lesson topic and not a greeting, say in one sentence that it is outside the lesson scope.

// Lesson content:
// ${context}
// ${STYLE_BLOCK}${withHistory ? `\n${FOLLOW_UP_BLOCK}` : ""}`;

// // Baseline 1: khong co noi dung bai hoc, chi dung kien thuc co san cua mo hinh.
// const buildBaselinePrompt = () => `
// You are a precise learning assistant. Answer the student's question using your general knowledge.

// RULES:
// 1. If the student greets (hello, hi, hey, etc.), reply politely in one sentence and ask how you can help.
// 2. If you are not sure of the answer, say so in one sentence instead of guessing.
// ${STYLE_BLOCK}`;

// // Baseline 2: khong co noi dung bai hoc nhung biet chu de va co quy tac pham vi.
// // Chi khac RAG o cho khong co noi dung bai hoc, dung de do cau hoi ngoai pham vi.
// const buildTopicBaselinePrompt = (lessonTitle) => `
// You are a precise learning assistant for a lesson titled "${lessonTitle}".
// Answer the student's question using your general knowledge about this topic.

// RULES:
// 1. If the student greets (hello, hi, hey, etc.), reply politely in one sentence and ask how you can help with today's lesson.
// 2. If the question is completely unrelated to the lesson topic and not a greeting, say in one sentence that it is outside the lesson scope.
// 3. If you are not sure of the answer, say so in one sentence instead of guessing.
// ${STYLE_BLOCK}`;

// const REWRITE_PROMPT = `You rewrite a student's last message for a lesson chatbot.
// Using the conversation history, rewrite the last message as one standalone question about the lesson, resolving references such as "it", "this" or "more detail".
// If the last message only asks to translate, simplify, shorten or rephrase your previous answer, reply exactly: KEEP
// Reply in the same language as the last message. Return only the question or KEEP. Do not answer the question.`;

// const sanitizeText = (text = "") =>
//   text
//     .replace(/\0/g, "")
//     .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, " ")
//     .replace(/\uFFFD/g, "")
//     .trim();

// const sanitizeHistory = (history) => {
//   if (!Array.isArray(history)) return [];
//   return history
//     .filter(
//       (m) =>
//         m &&
//         (m.role === "user" || m.role === "assistant") &&
//         typeof m.content === "string" &&
//         m.content.trim()
//     )
//     .slice(-MAX_HISTORY_MESSAGES)
//     .map((m) => ({
//       role: m.role,
//       content: sanitizeText(m.content).slice(0, MAX_HISTORY_CHARS),
//     }));
// };

// const chunkHash = (text = "") =>
//   crypto
//     .createHash("sha1")
//     .update(
//       String(text)
//         .toLowerCase()
//         .replace(/[^\p{L}\p{N}]+/gu, " ")
//         .trim()
//     )
//     .digest("hex")
//     .slice(0, 8);

// const getChunkId = (doc) =>
//   doc?.metadata?.chunkId ??
//   `c_${chunkHash(doc?.pageContent ?? doc?.metadata?.text ?? "")}`;

// const buildContextFromResults = (results) => {
//   if (!results?.length) return "No lesson content available.";

//   return sanitizeText(
//     results
//       .map((doc) => doc?.pageContent ?? "")
//       .filter(Boolean)
//       .join("\n\n")
//   );
// };

// const generateGroqAnswer = async (question, systemPrompt, history = []) => {
//   const response = await getGroqClient().chat.completions.create({
//     model: CHAT_MODEL,
//     temperature: 0,
//     reasoning_effort: "low",
//     messages: [
//       { role: "system", content: systemPrompt },
//       ...history,
//       { role: "user", content: question },
//     ],
//   });

//   const answer = response?.choices?.[0]?.message?.content;
//   if (!answer) throw new Error("Empty response from Groq");
//   return answer;
// };

// // Viet lai cau hoi noi tiep thanh cau hoi doc lap de truy xuat dung chunk.
// // Loi khi viet lai khong duoc chan chatbot: quay ve cau hoi goc.
// const rewriteQuestion = async (question, history) => {
//   if (!history.length) return question;
//   try {
//     const transcript = history
//       .map((m) => `${m.role === "user" ? "Student" : "Assistant"}: ${m.content}`)
//       .join("\n");
//     const response = await getGroqClient().chat.completions.create({
//       model: CHAT_MODEL,
//       temperature: 0,
//       reasoning_effort: "low",
//       max_completion_tokens: 400,
//       messages: [
//         { role: "system", content: REWRITE_PROMPT },
//         {
//           role: "user",
//           content: `Conversation history:\n${transcript}\n\nLast message: ${question}`,
//         },
//       ],
//     });
//     const rewritten = sanitizeText(
//       response?.choices?.[0]?.message?.content ?? ""
//     );
//     return rewritten || question;
//   } catch (error) {
//     console.error("REWRITE_QUESTION_ERROR:", error.message);
//     return question;
//   }
// };

// exports.chatWithSlide = async (req, res) => {
//   try {
//     const { question, subSectionId, mode, lessonTitle, history } = req.body;

//     if (!question?.trim()) {
//       return res.status(400).json({
//         success: false,
//         message: "Please enter a question.",
//       });
//     }

//     if (!subSectionId) {
//       return res.status(400).json({
//         success: false,
//         message: "Missing subSectionId.",
//       });
//     }

//     if (
//       !(await hasSubSectionCourseAccess({
//         userId: req.user.id,
//         accountType: req.user.accountType,
//         subSectionId,
//       }))
//     ) {
//       return res.status(403).json({
//         success: false,
//         message: "Enroll in this course to use the lesson assistant.",
//       });
//     }

//     const safeQuestion = sanitizeText(String(question));
//     const evalMode = process.env.EVAL_MODE === "true";

//     // Baseline (khong RAG): chi bat khi EVAL_MODE=true de nguoi dung that
//     // khong the bo qua rang buoc "chi tra loi theo bai hoc".
//     //   mode "baseline"       : kien thuc chung, khong biet chu de
//     //   mode "baseline_topic" : kien thuc chung, biet chu de (can lessonTitle)
//     if (evalMode && (mode === "baseline" || mode === "baseline_topic")) {
//       let systemPrompt;
//       if (mode === "baseline_topic") {
//         const safeTitle = sanitizeText(String(lessonTitle ?? ""));
//         if (!safeTitle) {
//           return res.status(400).json({
//             success: false,
//             message: "Missing lessonTitle for baseline_topic mode.",
//           });
//         }
//         systemPrompt = buildTopicBaselinePrompt(safeTitle);
//       } else {
//         systemPrompt = buildBaselinePrompt();
//       }

//       const t0 = Date.now();
//       const answer = await generateGroqAnswer(safeQuestion, systemPrompt);
//       return res.status(200).json({
//         success: true,
//         answer,
//         eval: {
//           mode,
//           latency_ms: Date.now() - t0,
//           model: CHAT_MODEL,
//         },
//       });
//     }

//     const safeHistory = sanitizeHistory(history);
//     const hasHistory = safeHistory.length > 0;

//     // Cau hoi noi tiep: viet lai thanh cau hoi doc lap truoc khi truy xuat.
//     const standalone = await rewriteQuestion(safeQuestion, safeHistory);
//     const keepPreviousAnswer = standalone === "KEEP";

//     const startedAt = Date.now();
//     let scored = [];
//     let retrievalMs = 0;

//     if (!keepPreviousAnswer) {
//       const embeddings = createEmbeddings(TaskType.RETRIEVAL_QUERY);
//       const vectorStore = await getVectorStore(
//         embeddings,
//         subSectionId.toString()
//       );
//       try {
//         scored = await vectorStore.similaritySearchWithScore(
//           standalone,
//           TOP_K_RESULTS
//         );
//       } catch (error) {
//         console.error("SIMILARITY_SEARCH_ERROR:", error.message);
//         return res.status(503).json({
//           success: false,
//           message:
//             "The lesson assistant is temporarily unavailable. Please try again later.",
//         });
//       }
//       retrievalMs = Date.now() - startedAt;
//     }

//     const relevant = scored.filter(([, score]) => score >= MIN_SCORE);
//     const searchResults = relevant.map(([doc]) => doc);
//     const scores = relevant.map(([, score]) => score);
//     const context = keepPreviousAnswer
//       ? "Not needed: the student asks about your previous answer."
//       : buildContextFromResults(searchResults);

//     const answer = await generateGroqAnswer(
//       safeQuestion,
//       buildSystemPrompt(context, { withHistory: hasHistory }),
//       safeHistory
//     );
//     const latencyMs = Date.now() - startedAt;

//     const payload = { success: true, answer };
//     if (evalMode) {
//       payload.eval = {
//         mode: "rag",
//         standalone_question: hasHistory ? standalone : undefined,
//         retrieved_chunks: searchResults.map((doc) => getChunkId(doc)).join("|"),
//         scores,
//         contexts: searchResults.map((doc) =>
//           sanitizeText(doc?.pageContent ?? "")
//         ),
//         metadata: searchResults.map((doc) => doc?.metadata ?? {}),
//         all_scores: scored.map(([, score]) => score),
//         previews: searchResults.map((doc) =>
//           sanitizeText(doc?.pageContent ?? "").slice(0, 120)
//         ),
//         retrieval_ms: retrievalMs,
//         latency_ms: latencyMs,
//         model: CHAT_MODEL,
//       };
//     }

//     return res.status(200).json(payload);
//   } catch (error) {
//     console.error("CHAT_WITH_SLIDE_ERROR:", error.message);
//     return res.status(500).json({
//       success: false,
//       message:
//         "An error occurred while processing the question. Please try again later.",
//     });
//   }
// };