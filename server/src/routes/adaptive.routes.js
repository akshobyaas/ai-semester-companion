const express = require("express");
const { ChatMessage, Topic, Unit, UserProgress, QuizAttempt } = require("../models");
const { requireAuth } = require("../middleware/auth.middleware");
const { agentRuntime } = require("../agents");
const { AgentContext } = require("../agents/base");
const { findOwnedCourse, findOwnedTopic } = require("../services/ownership");

const router = express.Router();

// POST /adaptive/doubt
router.post("/doubt", requireAuth, async (req, res, next) => {
  try {
    const { message, topic_id: topicId, course_id: bodyCourseId } = req.body;
    if (!message || !message.trim()) {
      return res.status(422).json({ detail: "message is required" });
    }
    if (!topicId && !bodyCourseId) {
      return res.status(422).json({ detail: "course_id or topic_id is required" });
    }

    // Retrieval is scoped by course, so a course must always be resolved —
    // either from the topic (Topic -> Unit -> Course) or passed directly.
    // Both paths verify the course belongs to the caller.
    let topicTitle = "";
    let courseId;
    if (topicId) {
      const owned = await findOwnedTopic(topicId, req.user._id);
      if (!owned) {
        return res.status(404).json({ detail: "Topic not found" });
      }
      topicTitle = owned.topic.title;
      courseId = owned.course._id.toString();
    } else {
      const course = await findOwnedCourse(bodyCourseId, req.user._id);
      if (!course) {
        return res.status(404).json({ detail: "Course not found" });
      }
      courseId = course._id.toString();
    }

    // Topic chats keep per-topic history; course-level chats keep per-course
    // history, so two courses' conversations never bleed into each other.
    const historyFilter = topicId
      ? { userId: req.user._id, topicId }
      : { userId: req.user._id, topicId: null, courseId };
    const recentDesc = await ChatMessage.find(historyFilter).sort({ createdAt: -1 }).limit(10);
    const chatHistory = recentDesc.reverse().map((m) => ({ role: m.role, content: m.content }));

    const context = new AgentContext({
      userId: req.user._id.toString(),
      courseId,
      topicId: topicId ? topicId.toString() : "",
    });
    context.set("question", message);
    context.set("topic_title", topicTitle);
    context.set("chat_history", chatHistory);

    const doubtAgent = agentRuntime.getAgent("doubt_agent");
    const result = await doubtAgent.run(context);

    if (!result.success) {
      return res
        .status(result.metadata?.httpStatus || 500)
        .json({ detail: result.error || "Failed to process doubt" });
    }

    const answer = result.data.answer || "I couldn't find an answer to that question.";

    await ChatMessage.create({
      userId: req.user._id,
      courseId,
      topicId: topicId || null,
      role: "user",
      content: message,
    });
    await ChatMessage.create({
      userId: req.user._id,
      courseId,
      topicId: topicId || null,
      role: "assistant",
      content: answer,
      contextUsed: result.data.sources_used,
    });

    return res.json({ answer, sources: result.data.sources_used || [] });
  } catch (err) {
    next(err);
  }
});

// GET /adaptive/recommend/:courseId
router.get("/recommend/:courseId", requireAuth, async (req, res, next) => {
  try {
    const { courseId } = req.params;

    if (!(await findOwnedCourse(courseId, req.user._id))) {
      return res.status(404).json({ detail: "Course not found" });
    }

    // Everything here is scoped to this course, so recommendations never
    // reflect the student's activity in a different course.
    const recentAttempts = await QuizAttempt.find({ userId: req.user._id, courseId })
      .sort({ completedAt: -1 })
      .limit(5);
    const unitIds = await Unit.find({ courseId }).distinct("_id");
    const courseTopicIds = await Topic.find({ unitId: { $in: unitIds } }).distinct("_id");
    const progressRecords = await UserProgress.find({ userId: req.user._id, topicId: { $in: courseTopicIds } });

    const lastScore = recentAttempts.length ? recentAttempts[0].percentage : 0;
    const avgScore = recentAttempts.length
      ? recentAttempts.reduce((sum, a) => sum + a.percentage, 0) / recentAttempts.length
      : 0;
    const consecutiveHigh = recentAttempts.filter((a) => a.percentage >= 80).length;
    const topicsCompleted = progressRecords.filter((p) => p.status === "completed").length;

    const totalTopics = courseTopicIds.length;

    const context = new AgentContext({ userId: req.user._id.toString(), courseId });
    context.set("evaluation_agent.percentage", lastScore);
    context.set("evaluation_agent.weak_areas", recentAttempts.length ? recentAttempts[0].weakAreas : []);
    context.set("current_difficulty", "intermediate");
    context.set("topics_completed", topicsCompleted);
    context.set("topics_total", totalTopics);
    context.set("consecutive_high_scores", consecutiveHigh);

    const adaptiveAgent = agentRuntime.getAgent("adaptive_agent");
    const result = await adaptiveAgent.run(context);

    if (!result.success) {
      // Recommendations are a nicety: on agent failure fall back to a safe
      // default rather than erroring the page.
      return res.json({ action: "continue", recommendation: { reasoning: "Continue learning" } });
    }

    return res.json({
      action: result.data.action || "continue",
      recommendation: result.data.recommendation || {},
      stats: {
        last_score: lastScore,
        average_score: avgScore,
        topics_completed: topicsCompleted,
        topics_total: totalTopics,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /adaptive/analytics/:courseId
router.get("/analytics/:courseId", requireAuth, async (req, res, next) => {
  try {
    const { courseId } = req.params;

    if (!(await findOwnedCourse(courseId, req.user._id))) {
      return res.status(404).json({ detail: "Course not found" });
    }

    const unitIds = await Unit.find({ courseId }).distinct("_id");
    const courseTopics = await Topic.find({ unitId: { $in: unitIds } });
    const topicMap = new Map(courseTopics.map((t) => [t._id.toString(), t.title]));
    const courseTopicIds = courseTopics.map((t) => t._id);

    const progressRecords = await UserProgress.find({ userId: req.user._id, topicId: { $in: courseTopicIds } });

    const quizAttempts = await QuizAttempt.find({ userId: req.user._id, courseId }).sort({ completedAt: 1 });

    const totalTopics = courseTopics.length;
    const completed = progressRecords.filter((p) => p.status === "completed").length;
    const avgScore = progressRecords.length
      ? progressRecords.reduce((sum, p) => sum + p.score, 0) / progressRecords.length
      : 0;
    const totalTime = progressRecords.reduce((sum, p) => sum + p.timeSpentMinutes, 0);

    const scoreHistory = quizAttempts.map((a) => ({
      date: a.completedAt.toISOString(),
      score: a.percentage,
      quiz_id: a.quizId,
    }));

    const weakAreas = [];
    const strongAreas = [];
    for (const p of progressRecords) {
      const topicName = topicMap.get(p.topicId.toString()) || "Unknown";
      if (p.score < 60) weakAreas.push(topicName);
      else if (p.score >= 80) strongAreas.push(topicName);
    }

    const topicPerformance = progressRecords.map((p) => ({
      topic_id: p.topicId,
      topic: topicMap.get(p.topicId.toString()) || "Unknown",
      score: p.score,
      status: p.status,
      time_spent: p.timeSpentMinutes,
      attempts: p.attempts,
    }));

    return res.json({
      total_topics: totalTopics,
      completed_topics: completed,
      completion_percentage: Math.round((completed / Math.max(totalTopics, 1)) * 100 * 10) / 10,
      average_score: Math.round(avgScore * 10) / 10,
      total_time_spent_minutes: totalTime,
      weak_areas: weakAreas,
      strong_areas: strongAreas,
      score_history: scoreHistory,
      topic_performance: topicPerformance,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
