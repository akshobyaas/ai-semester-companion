/**
 * Local embeddings: runs the all-MiniLM-L6-v2 sentence-transformer (384-dim)
 * in Node via @xenova/transformers (ONNX). No API key and no cost.
 *
 * Model weights (~90MB) are downloaded from Hugging Face on first use and
 * cached afterwards, so the first document upload after a fresh container
 * start is slower.
 */

const MODEL_ID = "Xenova/all-MiniLM-L6-v2"; // ONNX build of all-MiniLM-L6-v2

let extractorPromise = null;

async function getExtractor() {
  if (!extractorPromise) {
    // Lazy singleton: the model is loaded once and reused.
    const { pipeline } = await import("@xenova/transformers");
    extractorPromise = pipeline("feature-extraction", MODEL_ID);
  }
  return extractorPromise;
}

/**
 * Returns a normalized embedding vector for one text.
 */
async function embedText(text) {
  const extractor = await getExtractor();
  const output = await extractor(text, { pooling: "mean", normalize: true });
  return Array.from(output.data);
}

/**
 * Returns normalized embedding vectors for the given texts. Texts are
 * processed in batches to keep memory bounded.
 */
async function embedTexts(texts, batchSize = 32) {
  const extractor = await getExtractor();
  const results = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const outputs = await extractor(batch, { pooling: "mean", normalize: true });
    // outputs.dims = [batchLen, dim]; unpack each row into its own array
    const [batchLen, dim] = outputs.dims;
    for (let row = 0; row < batchLen; row++) {
      results.push(Array.from(outputs.data.slice(row * dim, (row + 1) * dim)));
    }
  }

  return results;
}

module.exports = { embedText, embedTexts, MODEL_ID };
