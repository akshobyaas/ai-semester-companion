const mongoose = require("mongoose");

const DifficultyLevel = ["beginner", "intermediate", "advanced"];

/**
 * Per-course adaptive state. Currently unused by the routes:
 * /adaptive/recommend computes its stats fresh from QuizAttempt and
 * UserProgress on every call.
 */
const learningStateSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    currentTopicId: { type: mongoose.Schema.Types.ObjectId, ref: "Topic", default: null },
    currentDifficulty: { type: String, enum: DifficultyLevel, default: "beginner" },
    overallScore: { type: Number, default: 0.0 },
    topicsCompleted: { type: Number, default: 0 },
    topicsTotal: { type: Number, default: 0 },
    weakTopics: { type: mongoose.Schema.Types.Mixed, default: [] },
    strongTopics: { type: mongoose.Schema.Types.Mixed, default: [] },
    recommendedNext: { type: mongoose.Schema.Types.Mixed, default: null },
    revisionQueue: { type: mongoose.Schema.Types.Mixed, default: [] },
    stateData: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

learningStateSchema.index({ userId: 1, courseId: 1 }, { unique: true });

module.exports = mongoose.model("LearningState", learningStateSchema);
