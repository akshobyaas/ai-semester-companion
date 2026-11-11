const path = require("path");
const { BaseAgent, AgentResult } = require("./base");
const fileProcessor = require("../services/fileProcessor");
const vectorStore = require("../services/vectorStore");

/**
 * Parses uploaded files, chunks them, and stores embedded chunks per
 * document. Chunks reference a real Document _id (not just a file path), so
 * the route passes `document_ids` alongside `file_paths` and `doc_types`.
 * Embeddings are generated per document rather than in one batch for the
 * whole course; revisit if embedding latency becomes a bottleneck.
 */
class IngestionAgent extends BaseAgent {
  constructor() {
    super("ingestion_agent", "Processes uploaded documents and extracts structured text");
  }

  async execute(context) {
    const courseId = context.courseId;
    const filePaths = context.get("file_paths", []);
    const docTypes = context.get("doc_types", []);
    const documentIds = context.get("document_ids", []);

    if (!filePaths.length) {
      return new AgentResult({ success: false, error: "No files provided" });
    }

    const processedDocs = [];
    let totalChunks = 0;

    for (let i = 0; i < filePaths.length; i++) {
      const filePath = filePaths[i];
      const docType = docTypes[i] || "other";
      const documentId = documentIds[i] || null;

      try {
        const text = await fileProcessor.extractText(filePath);

        if (!text || text.trim().length < 10) {
          console.warn(`[ingestion_agent] empty_extraction file=${filePath}`);
          continue;
        }

        const cleanedText = this._cleanText(text);
        const chunks = fileProcessor.chunkText(cleanedText);

        const metadataList = chunks.map((_, j) => ({
          courseId,
          docType,
          filePath,
          chunkIndex: j,
          filename: path.basename(filePath),
        }));

        if (chunks.length) {
          await vectorStore.addDocuments(courseId, documentId, chunks, metadataList);
          totalChunks += chunks.length;
        }

        processedDocs.push({
          file_path: filePath,
          doc_type: docType,
          text_length: cleanedText.length,
          num_chunks: chunks.length,
          extracted_text: cleanedText,
        });
      } catch (e) {
        console.error(`[ingestion_agent] file_processing_error file=${filePath} error=${e.message}`);
        continue; // one bad file doesn't fail the whole batch
      }
    }

    return new AgentResult({
      success: true,
      data: {
        processed_documents: processedDocs,
        total_chunks: totalChunks,
        course_id: courseId,
      },
      nextAgent: "knowledge_extraction_agent",
    });
  }

  /**
   * Collapses excessive whitespace and strips null bytes and other control
   * characters.
   */
  _cleanText(text) {
    let cleaned = text.replace(/\n{3,}/g, "\n\n");
    cleaned = cleaned.replace(/ {2,}/g, " ");
    cleaned = cleaned.replace(/\x00/g, "");
    // eslint-disable-next-line no-control-regex
    cleaned = cleaned.replace(/[\x01-\x08\x0b\x0c\x0e-\x1f]/g, "");
    cleaned = cleaned.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    return cleaned.trim();
  }
}

module.exports = IngestionAgent;
