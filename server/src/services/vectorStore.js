const { Chunk } = require("../models");
const { embedText, embedTexts } = require("./embeddingService");

/**
 * Retrieval is an exact brute-force cosine scan over a course's chunks.
 * MongoDB's $vectorSearch only works on Atlas, not on the community
 * `mongo:7` image used here, and an exact scan needs no extra index setup
 * and works on any MongoDB. If chunk volume grows large, swapping in Atlas
 * $vectorSearch is a change contained to `search()` below.
 */

/**
 * Embeds and stores chunks for one document.
 */
async function addDocuments(courseId, documentId, texts, metadataList = null) {
  if (!texts.length) return [];

  const embeddings = await embedTexts(texts);
  const docs = texts.map((text, i) => ({
    documentId,
    courseId,
    text,
    embedding: embeddings[i],
    metadata: metadataList ? metadataList[i] : null,
    chunkIndex: i,
  }));

  return Chunk.insertMany(docs);
}

function cosineSim(a, b) {
  // Both vectors are already unit-normalized by embedText/embedTexts
  // (normalize: true), so the dot product alone equals cosine similarity.
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

/**
 * Returns the topK most similar chunks for a course as
 * [{ text, score, metadata }], best first.
 */
async function search(courseId, query, topK = 5) {
  const chunks = await Chunk.find({ courseId }).lean();
  if (!chunks.length) return [];

  const queryEmbedding = await embedText(query);

  const scored = chunks.map((c) => ({
    text: c.text,
    score: cosineSim(queryEmbedding, c.embedding),
    metadata: c.metadata,
  }));

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.min(topK, scored.length));
}

/**
 * Deletes all chunks for a course.
 */
async function deleteCourseIndex(courseId) {
  await Chunk.deleteMany({ courseId });
}

/**
 * Removes the chunks of specific documents. Used before (re)processing so a
 * retry after a partly failed run doesn't leave duplicate chunks behind.
 */
async function deleteDocumentChunks(documentIds) {
  if (!documentIds.length) return;
  await Chunk.deleteMany({ documentId: { $in: documentIds } });
}

module.exports = { addDocuments, search, deleteCourseIndex, deleteDocumentChunks };
