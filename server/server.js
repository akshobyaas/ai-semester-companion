require("dotenv").config();

const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const { connectDB } = require("./src/config/db");
const { describeLlmError } = require("./src/services/llmErrors");

const app = express();
// Behind nginx in production, so rate limiting sees the real client IP.
app.set("trust proxy", 1);
const PORT = process.env.PORT || 8000;
const APP_NAME = process.env.APP_NAME || "AI Semester Companion";

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "1mb" })); // file uploads go through multer separately
app.use(morgan("dev"));

// Brute-force protection on login/register, and a broad cap on everything
// else. Rate limiting is skipped under test so the suite isn't throttled.
const isTest = process.env.NODE_ENV === "test";
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTest,
  message: { detail: "Too many attempts. Please try again in a few minutes." },
});
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTest,
  message: { detail: "Too many requests. Please slow down." },
});
app.use("/api/v1", apiLimiter);
app.use("/api/v1/auth/login", authLimiter);
app.use("/api/v1/auth/register", authLimiter);

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "healthy", app: APP_NAME, version: "1.0.0" });
});

// Route modules
app.use("/api/v1/auth", require("./src/routes/auth.routes"));
app.use("/api/v1/ingestion", require("./src/routes/ingestion.routes"));
app.use("/api/v1/learning", require("./src/routes/learning.routes"));
app.use("/api/v1/adaptive", require("./src/routes/adaptive.routes"));
app.use("/api/v1/quiz", require("./src/routes/quiz.routes"));
app.use("/api/v1/flashcards", require("./src/routes/flashcard.routes"));
app.use("/api/v1/revision", require("./src/routes/revision.routes"));
app.use("/api/v1/users", require("./src/routes/users.routes"));

// JSON 404 for unmatched routes (instead of Express's default HTML page)
app.use((req, res) => {
  res.status(404).json({ detail: `Not found: ${req.method} ${req.originalUrl}` });
});

/**
 * Global error handler. Maps the error classes that occur in practice to
 * meaningful statuses: malformed JSON (400), Mongoose validation (422),
 * malformed ObjectId (400), LLM provider errors (429/502/503), and a generic
 * 500 for everything else.
 */
app.use((err, req, res, next) => {
  console.error(err);

  if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(400).json({ detail: "Malformed JSON in request body" });
  }

  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ detail: "File exceeds the maximum upload size" });
  }
  if (err.name === "MulterError") {
    return res.status(400).json({ detail: err.message });
  }

  const llmError = describeLlmError(err);
  if (llmError) {
    return res.status(llmError.status).json({ detail: llmError.message });
  }

  if (err.name === "ValidationError") {
    const fields = Object.keys(err.errors || {});
    return res.status(422).json({ detail: `Validation failed: ${fields.join(", ")}` });
  }

  if (err.name === "CastError") {
    return res.status(400).json({ detail: `Invalid ID format: ${err.value}` });
  }

  const status = err.status || 500;
  // Never leak internal error details for server faults in production.
  const detail =
    status >= 500 && process.env.NODE_ENV === "production"
      ? "Internal server error"
      : err.message || "Internal server error";
  return res.status(status).json({ detail });
});

async function start() {
  const maxRetries = 10;
  let attempt = 0;

  // Retry loop so the server container doesn't crash-loop while
  // waiting for the mongo container to finish initializing.
  while (attempt < maxRetries) {
    try {
      await connectDB();
      break;
    } catch (err) {
      attempt += 1;
      console.warn(`[db] connection attempt ${attempt}/${maxRetries} failed: ${err.message}`);
      if (attempt >= maxRetries) {
        console.error("[db] could not connect to MongoDB, exiting");
        process.exit(1);
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[server] ${APP_NAME} listening on port ${PORT}`);
  });
}

if (require.main === module) {
  start();
}

module.exports = app;
