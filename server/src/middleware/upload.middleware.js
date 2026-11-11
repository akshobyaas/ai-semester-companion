const path = require("path");
const multer = require("multer");

const ALLOWED_EXTENSIONS = new Set([".pdf", ".docx", ".doc", ".txt", ".png", ".jpg", ".jpeg"]);
const MAX_UPLOAD_SIZE = parseInt(process.env.MAX_UPLOAD_SIZE || "52428800", 10); // 50MB

// Memory storage so the route can write validated files to disk itself.
// Size and type are enforced here, before anything is buffered or stored.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_SIZE, files: 20 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      const err = new Error(
        `Unsupported file type "${ext || file.originalname}". Allowed: ${[...ALLOWED_EXTENSIONS].join(", ")}`
      );
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

module.exports = { upload, ALLOWED_EXTENSIONS, MAX_UPLOAD_SIZE };
