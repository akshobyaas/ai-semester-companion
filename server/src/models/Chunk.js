const mongoose = require("mongoose");

/**
 * A text chunk of an uploaded document together with its embedding.
 *
 * courseId is denormalized from the parent document so retrieval queries can
 * filter by course without a join/populate.
 */
const chunkSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Document",
      required: true,
      index: true,
    },
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
      required: true,
      index: true,
    },
    text: {
      type: String,
      required: true,
    },
    // Dimension depends on the embedding model (384 for all-MiniLM-L6-v2)
    // (e.g. 1536 for text-embedding-3-small). Left unconstrained here;
    // the Atlas Vector Search index definition enforces dimensionality.
    embedding: {
      type: [Number],
      required: true,
      // Mongoose quirk: `required: true` on an array only checks it isn't
      // `undefined` — an omitted array auto-initializes to `[]`, which
      // satisfies "required" but is useless for vector search. This
      // validator closes that gap.
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: "embedding must be a non-empty array",
      },
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    chunkIndex: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

module.exports = mongoose.model("Chunk", chunkSchema);
