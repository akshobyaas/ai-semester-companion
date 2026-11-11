const mongoose = require("mongoose");

const courseSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      minlength: 3,
      trim: true,
    },
    description: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

// Note: MongoDB has no native cascade. If course deletion is added, it must
// explicitly delete the course's Documents, Chunks, Units, Topics and Roadmap.

module.exports = mongoose.model("Course", courseSchema);
