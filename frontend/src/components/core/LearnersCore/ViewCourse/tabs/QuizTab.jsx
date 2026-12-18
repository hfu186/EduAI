/* eslint-disable react/prop-types */
import { useState, useMemo, useEffect } from "react";
import { useSelector, useDispatch } from "react-redux";
import { apiConnector } from "@/services/apiConnector";
import { MdCheckCircle, MdFlag, MdSend } from "react-icons/md";
import { courseEndpoints } from "@/services/apis";
import { toast } from "react-hot-toast";
import { updateCompletedLectures } from "@/slices/viewCourseSlice";

function ReportQuestion({
  question,
  questionIndex,
  subSectionId,
  reported,
  onReported,
}) {
  const { token } = useSelector((state) => state.auth);
  const userId = useSelector((state) => state.profile.user?.id);

  const [isOpen, setIsOpen] = useState(false);
  const [issueType, setIssueType] = useState("incorrect_answer");
  const [details, setDetails] = useState("");
  const [isReporting, setIsReporting] = useState(false);

  const openForm = () => {
    setIssueType("incorrect_answer");
    setDetails("");
    setIsOpen(true);
  };
  

  const handleReportIssue = async () => {
    setIsReporting(true);
    onReported(questionIndex);
    setIsOpen(false);
    toast.success("Thanks for helping us improve this quiz.");
    try {
      const response = await apiConnector(
        "POST",
        courseEndpoints.REPORT_AI_QUIZ_ISSUE_API,
        {
          userId,
          subSectionId,
          questionIndex,
          question: question.question,
          options: question.options,
          correctAnswer: question.correctAnswer,
          issueType,
          details,
        },
        { Authorization: `Bearer ${token}` },
      );

      if (!response?.data?.success) {
        toast.error(response?.data?.message || "Failed to submit your report.");
      }
    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Failed to submit your report. Please try again.",
      );
    } finally {
      setIsReporting(false);
    }
  };

  if (reported) {
    return (
      <p className="mt-4 text-right text-sm text-caribbeangreen-200">
        Issue reported
      </p>
    );
  }

  return (
    <>
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={openForm}
          className="inline-flex items-center gap-2 text-sm text-richblack-300 hover:text-yellow-50"
        >
          <MdFlag size={16} />
          Report an issue
        </button>
      </div>

      {isOpen && (
        <div className="mt-4 space-y-3 rounded-lg border border-richblack-600 bg-richblack-800 p-4">
          <label className="block text-sm text-richblack-200">
            What is wrong with this question?
            <select
              value={issueType}
              onChange={(event) => setIssueType(event.target.value)}
              className="mt-2 w-full rounded-md border border-richblack-600 bg-richblack-900 px-3 py-2 text-white"
            >
              <option value="incorrect_answer">
                The marked answer is incorrect
              </option>
              <option value="unclear_question">The question is unclear</option>
              <option value="incorrect_options">
                The answer options are incorrect
              </option>
              <option value="other">Other issue</option>
            </select>
          </label>
          <label className="block text-sm text-richblack-200">
            Additional details (optional)
            <textarea
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              maxLength={1000}
              rows={3}
              className="mt-2 w-full resize-y rounded-md border border-richblack-600 bg-richblack-900 px-3 py-2 text-white"
              placeholder="Tell us what should be corrected..."
            />
          </label>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              disabled={isReporting}
              className="rounded-md px-3 py-2 text-sm text-richblack-200 hover:text-white disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleReportIssue}
              disabled={isReporting}
              className="inline-flex items-center gap-2 rounded-md bg-yellow-400 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
            >
              <MdSend size={16} />
              {isReporting ? "Sending..." : "Submit report"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default function QuizTab({ quizData, courseId, subSectionId }) {
  const dispatch = useDispatch();
  const { token } = useSelector((state) => state.auth);
  const { completedLectures } = useSelector((state) => state.viewCourse);

  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showAnswerReview, setShowAnswerReview] = useState(false);
  const [reportedQuestions, setReportedQuestions] = useState([]);

  useEffect(() => {
    setAnswers({});
    setResult(null);
    setShowAnswerReview(false);
    setReportedQuestions([]);
  }, [subSectionId]);

  const parsedQuestions = useMemo(() => {
    if (!quizData) return [];

    if (typeof quizData === "object" && !Array.isArray(quizData)) {
      return quizData.questions || [];
    }

    if (typeof quizData === "string") {
      try {
        const parsed = JSON.parse(quizData);
        return parsed.questions || (Array.isArray(parsed) ? parsed : []);
      } catch {
        return [];
      }
    }

    return Array.isArray(quizData) ? quizData : [];
  }, [quizData]);

  const isAlreadyCompleted = useMemo(
    () => completedLectures.some((id) => String(id) === String(subSectionId)),
    [completedLectures, subSectionId],
  );

  const handleOptionChange = (questionIndex, optionIndex) => {
    setAnswers((prev) => ({
      ...prev,
      [questionIndex]: optionIndex,
    }));
  };

  const handleSubmit = async () => {
    if (Object.keys(answers).length < parsedQuestions.length) {
      toast.error("Please answer all questions.");
      return;
    }

    setLoading(true);

    try {
      const formattedAnswers = Object.entries(answers).map(
        ([qIdx, optIdx]) => ({
          questionIndex: Number(qIdx),
          optionIndex: optIdx,
        }),
      );

      const response = await apiConnector(
        "POST",
        courseEndpoints.SUBMIT_QUIZ_API,
        { courseId, subSectionId, answers: formattedAnswers },
        { Authorization: `Bearer ${token}` },
      );

      if (response?.data?.success) {
        const quizResult = response.data.data;
        setResult(quizResult);

        if (quizResult.pass && !isAlreadyCompleted) {
          dispatch(updateCompletedLectures(subSectionId));
          toast.success("Congratulations! You have completed this quiz.");
        }
      }
    } catch {
      toast.error("Submission failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = () => {
    setResult(null);
    setAnswers({});
    setShowAnswerReview(false);
  };

  const handleReported = (questionIndex) => {
    setReportedQuestions((previous) => [...previous, questionIndex]);
  };

  if (result) {
    return (
      <div className="flex flex-col items-center justify-center p-10 bg-richblack-800 rounded-2xl border border-richblack-700 shadow-2xl animate-fadeIn">
        <h2 className="text-2xl font-bold text-white mb-6">Quiz Result</h2>

        <div
          className={`text-3xl font-bold mb-4 ${
            result.pass ? "text-caribbeangreen-200" : "text-pink-200"
          }`}
        >
          {result.score}/100
        </div>

        <p className="text-richblack-300 text-center text-lg mb-8">
          You answered{" "}
          <span className="text-white font-bold">{result.correctCount}</span>{" "}
          out of {result.totalQuestions} questions correctly.
        </p>

        <div
          className={`px-8 py-3 rounded-full font-bold text-lg ${
            result.pass
              ? "bg-caribbeangreen-900 text-caribbeangreen-50"
              : "bg-pink-900 text-pink-50"
          }`}
        >
          {result.pass
            ? "🎉 Congratulations! You passed."
            : "Not passed – Please try again."}
        </div>

        <div className="mt-10 flex items-center gap-6">
          <button
            type="button"
            onClick={() => setShowAnswerReview((visible) => !visible)}
            className="rounded-full border border-richblack-500 px-6 py-2 font-bold text-white transition-colors hover:bg-richblack-700"
          >
            {showAnswerReview ? "Hide review" : "Review answers"}
          </button>
          <button
            type="button"
            onClick={handleRetry}
            className="rounded-full border border-richblack-500 px-6 py-2 font-bold text-white transition-colors hover:text-yellow-50 transition-all"
          >
            Retake Quiz
          </button>
        </div>

        {showAnswerReview && (
          <div className="w-full max-w-3xl space-y-5 pt-8 text-left">
            <h3 className="text-lg font-bold text-white">Answer review</h3>
            {parsedQuestions.map((question, qIndex) => {
              const canShowCorrect = question.correctAnswer != null;

              return (
                <section
                  key={`${subSectionId}-${qIndex}`}
                  className="rounded-xl border border-richblack-700 bg-richblack-900/60 p-5"
                >
                  <p className="mb-4 font-medium text-white">
                    <span className="mr-2 font-bold text-yellow-400">
                      {qIndex + 1}.
                    </span>
                    {question.question}
                  </p>

                  <div className="space-y-2">
                    {question.options.map((option, optIndex) => {
                      const isCorrect =
                        canShowCorrect &&
                        optIndex === Number(question.correctAnswer);
                      const isSelected = answers[qIndex] === optIndex;
                      const optionStyle = isCorrect
                        ? "border-caribbeangreen-200 bg-caribbeangreen-200/10 text-caribbeangreen-100"
                        : isSelected
                          ? canShowCorrect
                            ? "border-pink-300 bg-pink-300/10 text-pink-100"
                            : "border-yellow-400 bg-yellow-500/10 text-white"
                          : "border-richblack-700 text-richblack-300";

                      return (
                        <div
                          key={optIndex}
                          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 ${optionStyle}`}
                        >
                          <span className="text-sm">{option}</span>
                          <span className="shrink-0 text-xs font-semibold">
                            {isCorrect
                              ? "Correct answer"
                              : isSelected
                                ? "Your answer"
                                : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <ReportQuestion
                    question={question}
                    questionIndex={qIndex}
                    subSectionId={subSectionId}
                    reported={reportedQuestions.includes(qIndex)}
                    onReported={handleReported}
                  />
                </section>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto py-10 px-4 space-y-10">
      {isAlreadyCompleted && (
        <div className="bg-emerald-500/10 border border-emerald-400/30 text-emerald-300 px-5 py-3 rounded-xl text-sm text-center flex items-center justify-center gap-2">
          <MdCheckCircle size={18} />
          You’ve completed this lesson. You may retake the quiz anytime.
        </div>
      )}

      <div className="space-y-2 text-center">
        <h2 className="text-3xl font-bold text-white tracking-tight">
          Quiz Assessment
        </h2>
        <p className="text-richblack-400 text-sm">
          Choose the most accurate answer for each question.
        </p>
        <p className="text-richblack-500 text-xs">
          {parsedQuestions.length} Questions
        </p>
      </div>

      <div className="space-y-8">
        {parsedQuestions.map((question, qIndex) => (
          <div
            key={qIndex}
            className="bg-richblack-800/70 backdrop-blur-sm p-6 rounded-2xl shadow-md border border-richblack-700/50"
          >
            <p className="text-lg text-white font-medium mb-6 leading-relaxed">
              <span className="text-yellow-400 font-semibold mr-2">
                {qIndex + 1}.
              </span>
              {question.question}
            </p>

            <div className="space-y-3">
              {question.options.map((option, optIndex) => {
                const isSelected = answers[qIndex] === optIndex;

                return (
                  <label
                    key={optIndex}
                    className={`flex items-center gap-4 px-4 py-3 rounded-xl cursor-pointer transition-all duration-200 ${
                      isSelected
                        ? "bg-yellow-500/10 border border-yellow-400"
                        : "bg-richblack-900/60 border border-transparent hover:bg-richblack-700/60"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`question-${qIndex}`}
                      checked={isSelected}
                      onChange={() => handleOptionChange(qIndex, optIndex)}
                      className="hidden"
                    />

                    <div
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition ${
                        isSelected
                          ? "border-yellow-400"
                          : "border-richblack-500"
                      }`}
                    >
                      {isSelected && (
                        <div className="w-2 h-2 rounded-full bg-yellow-400" />
                      )}
                    </div>

                    <span
                      className={`text-sm ${
                        isSelected
                          ? "text-white font-medium"
                          : "text-richblack-200"
                      }`}
                    >
                      {option}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-center pt-6">
        <button
          onClick={handleSubmit}
          disabled={loading}
          className="px-14 py-3 rounded-full font-semibold text-base transition-all duration-200
          bg-yellow-400 text-black hover:scale-105 hover:shadow-lg
          disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading ? "Submitting..." : "Submit Quiz"}
        </button>
      </div>
    </div>
  );
}
