const mongoose = require("mongoose");

/**
 * Flashcard with SM-2 spaced-repetition scheduling fields.
 */
const flashcardSchema = new mongoose.Schema(
  {
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
      index: true,
    },
    question: { type: String, required: true },
    answer: { type: String, required: true },
    topic: { type: String, default: null },
    difficulty: { type: String, default: "medium" },
    reviewInterval: { type: Number, default: 1 }, // days
    nextReview: { type: Date, default: null },
    easeFactor: { type: Number, default: 2.5 },
    repetitions: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// GET /revision/flashcards/{course_id}?due_only=true filters + sorts on this
flashcardSchema.index({ courseId: 1, nextReview: 1 });

module.exports = mongoose.model("Flashcard", flashcardSchema);
