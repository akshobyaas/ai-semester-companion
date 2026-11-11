const fs = require("fs/promises");
const path = require("path");
const { PDFParse } = require("pdf-parse");
const mammoth = require("mammoth");

/**
 * Extracts plain text from uploaded files.
 *
 * Supported: .pdf, .docx, .txt, .png, .jpg, .jpeg. PowerPoint is not
 * supported. .doc is accepted by extension, but mammoth only reliably reads
 * the modern .docx format, so true legacy binary .doc files will fail.
 */
const SUPPORTED_EXTENSIONS = new Set([".pdf", ".docx", ".doc", ".txt", ".png", ".jpg", ".jpeg"]);

async function extractText(filePath) {
  const ext = path.extname(filePath).toLowerCase();

  if (ext === ".pdf") return extractFromPdf(filePath);
  if (ext === ".docx" || ext === ".doc") return extractFromDocx(filePath);
  if (ext === ".txt") return extractFromTxt(filePath);
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg") return extractFromImage(filePath);

  throw new Error(`Unsupported file type: ${ext}`);
}

async function extractFromPdf(filePath) {
  const buffer = await fs.readFile(filePath);
  const parser = new PDFParse({ data: buffer });
  const result = await parser.getText();
  let text = (result.text || "").trim();

  // Falls back to OCR if the extracted text is under 100 characters
  // (scanned/image-only PDFs). Mirrored here, though see the OCR note below.
  if (text.length < 100) {
    text = await ocrPdf(filePath);
  }
  return text;
}

async function extractFromDocx(filePath) {
  const buffer = await fs.readFile(filePath);
  const { value } = await mammoth.extractRawText({ buffer });
  // mammoth's raw text
  // already comes paragraph-separated by single newlines, so normalize.
  return value
    .split("\n")
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .join("\n\n");
}

async function extractFromTxt(filePath) {
  return fs.readFile(filePath, { encoding: "utf-8" });
}

async function extractFromImage(filePath) {
  try {
    const { createWorker } = require("tesseract.js");
    const worker = await createWorker("eng");
    const {
      data: { text },
    } = await worker.recognize(filePath);
    await worker.terminate();
    return text;
  } catch (e) {
    // Fall back to a marker string so one bad image doesn't fail the batch
    return `[OCR Error: ${e.message}]`;
  }
}

async function ocrPdf(filePath) {
  // Best-effort fallback: scanned PDFs are not rasterized for OCR, so a PDF
  // without an embedded text layer yields no text.
  try {
    return "[No text extracted]";
  } catch {
    return "[OCR processing failed]";
  }
}

/**
 * Splits text into ~chunkSize-character chunks on word boundaries. The last
 * overlap/5 words of each chunk are carried into the next for context.
 */
function chunkText(text, chunkSize = 1000, overlap = 200) {
  if (!text) return [];

  const chunks = [];
  const sentences = text.replace(/\n\n/g, "\n").split("\n");
  let currentChunk = "";

  for (const sentence of sentences) {
    if (currentChunk.length + sentence.length > chunkSize) {
      if (currentChunk) {
        chunks.push(currentChunk.trim());
      }
      const words = currentChunk.split(/\s+/).filter(Boolean);
      const overlapWordCount = Math.floor(overlap / 5);
      const overlapText = words.length ? words.slice(-overlapWordCount).join(" ") : "";
      currentChunk = `${overlapText} ${sentence}`;
    } else {
      currentChunk += `\n${sentence}`;
    }
  }

  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}

module.exports = { extractText, chunkText, SUPPORTED_EXTENSIONS };
