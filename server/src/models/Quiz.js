const mongoose = require("mongoose");

const QuestionType = ["mcq", "short_answer", "conceptual"];
const DifficultyLevel = ["beginner", "intermediate", "advanced"];

const questionSchema = new mongoose.Schema(
  {
    questionType: { type: String, enum: QuestionType, required: true },
    questionText: { type: String, required: true },
    options: { type: mongoose.Schema.Types.Mixed, default: null }, // MCQ option list
    correctAnswer: { type: String, required: true },
    explanation: { type: String, default: null },
    points: { type: Number, default: 1 },
    orderIndex: { type: Number, default: 0 },
  },
  { _id: true } // embedded but keeps its own id — question_id in submissions refers to this
);

const quizSchema = new mongoose.Schema(
  {
    topicId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Topic",
      required: true,
      index: true,
    },
    title: { type: String, default: null },
    difficulty: { type: String, enum: DifficultyLevel, default: "intermediate" },
    questions: [questionSchema],
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

const quizAttemptSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    quizId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Quiz",
      required: true,
      index: true,
    },
    // Denormalized from Quiz -> Topic -> Unit -> Course so course-level
    // queries don't need a multi-hop lookup.
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
      index: true,
    },
    // { questionId: userAnswer } — Mixed rather than Map so it serializes
    // to plain JSON.
    answers: { type: mongoose.Schema.Types.Mixed, default: {} },
    score: { type: Number, default: 0.0 },
    maxScore: { type: Number, default: 0.0 },
    percentage: { type: Number, default: 0.0 },
    timeTakenSeconds: { type: Number, default: null },
    feedback: { type: mongoose.Schema.Types.Mixed, default: [] }, // per-question feedback
    weakAreas: { type: mongoose.Schema.Types.Mixed, default: [] },
    completedAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

// Supports GET /quiz/attempts/:courseId (per user, newest first).
quizAttemptSchema.index({ userId: 1, courseId: 1, completedAt: -1 });

module.exports = {
  Quiz: mongoose.model("Quiz", quizSchema),
  QuizAttempt: mongoose.model("QuizAttempt", quizAttemptSchema),
  QuestionType,
};
