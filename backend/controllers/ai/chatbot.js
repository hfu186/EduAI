const crypto = require("crypto");
const { Pinecone } = require("@pinecone-database/pinecone");
const { PineconeStore } = require("@langchain/pinecone");
const Groq = require("groq-sdk");
const { hasSubSectionCourseAccess } = require("../../utils/courseAccess");
const { createEmbeddings, TaskType } = require("../../config/embeddings");

const CHAT_MODEL = process.env.GROQ_CHAT_MODEL || "openai/gpt-oss-20b";
const TOP_K_RESULTS = 5;
const MIN_SCORE = Number(process.env.RAG_MIN_SCORE ?? 0.3);

let groqClient = null;
let pineconeIndex = null;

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
    const embeddings = createEmbeddings(TaskType.RETRIEVAL_QUERY);
    const vectorStore = await getVectorStore(
      embeddings,
      subSectionId.toString()
    );

    const startedAt = Date.now();
    let scored;
    try {
      scored = await vectorStore.similaritySearchWithScore(
        safeQuestion,
        TOP_K_RESULTS
      );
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
    const answer = await generateGroqAnswer(safeQuestion, context);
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