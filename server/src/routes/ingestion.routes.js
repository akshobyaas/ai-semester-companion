const express = require("express");
const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

const { Course, Document, DocumentType, Unit, Topic, Roadmap } = require("../models");
const { requireAuth } = require("../middleware/auth.middleware");
const { upload } = require("../middleware/upload.middleware");
const { agentRuntime } = require("../agents");
const { AgentContext } = require("../agents/base");
const { LearningPhase } = require("../agents/runtime");
const vectorStore = require("../services/vectorStore");

const router = express.Router();
const UPLOAD_DIR = process.env.UPLOAD_DIR || "./data/uploads";

// POST /ingestion/courses
router.post("/courses", requireAuth, async (req, res, next) => {
  try {
    const { title, description } = req.body;
    if (!title || title.length < 3) {
      return res.status(422).json({ detail: "title must be at least 3 characters" });
    }

    const course = await Course.create({
      userId: req.user._id,
      title,
      description: description ?? null,
    });

    return res.status(201).json(courseResponse(course));
  } catch (err) {
    next(err);
  }
});

// GET /ingestion/courses
router.get("/courses", requireAuth, async (req, res, next) => {
  try {
    const courses = await Course.find({ userId: req.user._id });
    return res.json(courses.map(courseResponse));
  } catch (err) {
    next(err);
  }
});

// POST /ingestion/courses/:courseId/upload
router.post("/courses/:courseId/upload", requireAuth, upload.array("files"), async (req, res, next) => {
  try {
    const { courseId } = req.params;
    const { doc_type: docType } = req.body;

    const course = await Course.findOne({ _id: courseId, userId: req.user._id }).catch(() => null);
    if (!course) {
      return res.status(404).json({ detail: "Course not found" });
    }

    if (!DocumentType.includes(docType)) {
      return res.status(400).json({ detail: `Invalid doc_type. Use: ${DocumentType.join(", ")}` });
    }

    const files = req.files || [];
    const courseUploadDir = path.join(UPLOAD_DIR, String(courseId));
    await fs.mkdir(courseUploadDir, { recursive: true });

    const createdDocs = [];
    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase();
      const fileId = crypto.randomUUID();
      const filePath = path.join(courseUploadDir, `${fileId}${ext}`);

      await fs.writeFile(filePath, file.buffer);

      const doc = await Document.create({
        courseId: course._id,
        filename: file.originalname,
        filePath,
        fileType: ext.replace(".", ""),
        docType,
        processed: false,
      });
      createdDocs.push(doc);
    }

    return res.json(createdDocs.map(documentResponse));
  } catch (err) {
    next(err);
  }
});

// GET /ingestion/courses/:courseId/documents
router.get("/courses/:courseId/documents", requireAuth, async (req, res, next) => {
  try {
    const { courseId } = req.params;

    const course = await Course.findOne({ _id: courseId, userId: req.user._id }).catch(() => null);
    if (!course) {
      return res.status(404).json({ detail: "Course not found" });
    }

    const documents = await Document.find({ courseId: course._id }).sort({ createdAt: -1 });
    return res.json(documents.map(documentResponse));
  } catch (err) {
    next(err);
  }
});

// POST /ingestion/courses/:courseId/process
router.post("/courses/:courseId/process", requireAuth, async (req, res, next) => {
  try {
    const { courseId } = req.params;

    const course = await Course.findOne({ _id: courseId, userId: req.user._id }).catch(() => null);
    if (!course) {
      return res.status(404).json({ detail: "Course not found" });
    }

    const unprocessedDocs = await Document.find({ courseId: course._id, processed: false });
    if (!unprocessedDocs.length) {
      return res.status(400).json({ detail: "No unprocessed documents found" });
    }

    const context = new AgentContext({
      userId: req.user._id.toString(),
      courseId: courseId.toString(),
    });
    context.set(
      "file_paths",
      unprocessedDocs.map((d) => d.filePath)
    );
    context.set(
      "doc_types",
      unprocessedDocs.map((d) => d.docType)
    );
    // Lets chunks reference a real Document id rather than a file path.
    context.set(
      "document_ids",
      unprocessedDocs.map((d) => d._id)
    );

    const pipelinePhases = [
      LearningPhase.INGESTION,
      LearningPhase.KNOWLEDGE_EXTRACTION,
      LearningPhase.WEIGHTAGE_ANALYSIS,
      LearningPhase.ROADMAP_GENERATION,
    ];

    // A previous run that failed after ingestion already stored these
    // documents' chunks. Clear them so the retry doesn't duplicate them.
    const unprocessedIds = unprocessedDocs.map((d) => d._id);
    await vectorStore.deleteDocumentChunks(unprocessedIds);

    const results = await agentRuntime.executePipeline(pipelinePhases, context);

    const pipelineResults = {};
    for (const [phase, result] of Object.entries(results)) {
      pipelineResults[phase] = { success: result.success, error: result.error };
    }

    // A failed run leaves the documents unprocessed so it can simply be
    // retried (e.g. after a temporary LLM error or quota limit).
    const failedPhase = Object.entries(results).find(([, result]) => !result.success);
    if (failedPhase) {
      const [phaseName, result] = failedPhase;
      return res.status(502).json({
        detail: `Processing failed at ${phaseName}: ${result.error}`,
        pipeline_results: pipelineResults,
      });
    }

    const roadmapData = context.get("roadmap_agent.roadmap", {});

    // Persist the generated roadmap as Unit/Topic/Roadmap documents. Only
    // reached when the whole pipeline succeeded.
    await persistRoadmap(course._id, roadmapData);

    // Marked processed only once everything above has been saved, so any
    // failure before this point leaves the run retryable.
    await Document.updateMany({ _id: { $in: unprocessedIds } }, { processed: true });

    return res.json({
      status: "success",
      message: "Course processed successfully",
      roadmap: roadmapData,
      pipeline_results: pipelineResults,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Walks roadmap.phases[].units[].topics[] and creates real Unit and Topic
 * documents, then upserts the Roadmap summary document.
 *   - Existing Units/Topics/Roadmap for the course are cleared first, so
 *     re-running /process after uploading more documents doesn't duplicate.
 *   - Subtopics and prerequisites are not populated: the roadmap JSON does
 *     not carry them through from the knowledge-extraction step.
 */
async function persistRoadmap(courseId, roadmapData) {
  // Read this course's unit ids first so Topic cleanup is scoped to this
  // course only.
  const existingUnitIds = await Unit.find({ courseId }).distinct("_id");
  await Topic.deleteMany({ unitId: { $in: existingUnitIds } });
  await Unit.deleteMany({ courseId });

  let unitOrder = 0;
  for (const phase of roadmapData.phases || []) {
    for (const unitData of phase.units || []) {
      const unit = await Unit.create({
        courseId,
        title: unitData.unit_title || "Untitled Unit",
        orderIndex: unitOrder++,
      });

      let topicOrder = 0;
      for (const topicData of unitData.topics || []) {
        await Topic.create({
          unitId: unit._id,
          title: topicData.title || "Untitled Topic",
          difficulty: topicData.difficulty || "beginner",
          orderIndex: topicData.order ?? topicOrder++,
          estimatedMinutes: topicData.estimated_minutes || 30,
          importanceScore: topicData.importance_score || 0,
        });
      }
    }
  }

  await Roadmap.findOneAndUpdate(
    { courseId },
    {
      courseId,
      structure: roadmapData,
      totalTopics: roadmapData.total_topics || 0,
      estimatedHours: roadmapData.estimated_hours || 0,
    },
    { upsert: true, new: true }
  );
}

function courseResponse(course) {
  return {
    id: course._id,
    user_id: course.userId,
    title: course.title,
    description: course.description,
    created_at: course.createdAt,
  };
}

function documentResponse(doc) {
  return {
    id: doc._id,
    course_id: doc.courseId,
    filename: doc.filename,
    file_type: doc.fileType,
    doc_type: doc.docType,
    processed: doc.processed,
    created_at: doc.createdAt,
  };
}

module.exports = router;