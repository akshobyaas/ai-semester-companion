const mongoose = require("mongoose");

/**
 * Generated revision material: cheat sheets, formula sheets, quick notes and
 * exam summaries.
 */
const revisionLogSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true, index: true },
    topic: { type: String, required: true },
    revisionType: {
      type: String,
      enum: ["cheat_sheet", "formula_sheet", "quick_notes", "exam_summary"],
      default: "cheat_sheet",
    },
    content: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

module.exports = mongoose.model("RevisionLog", revisionLogSchema);
