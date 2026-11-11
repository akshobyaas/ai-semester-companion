const { createDefaultRuntime, LearningPhase } = require("./runtime");
const IngestionAgent = require("./ingestionAgent");
const TeachingAgent = require("./teachingAgent");
const DoubtAgent = require("./doubtAgent");
const QuizAgent = require("./quizAgent");
const EvaluationAgent = require("./evaluationAgent");
const KnowledgeExtractionAgent = require("./knowledgeAgent");
const WeightageAnalysisAgent = require("./weightageAgent");
const RoadmapAgent = require("./roadmapAgent");
const AdaptiveAgent = require("./adaptiveAgent");

/**
 * Builds the runtime with every agent registered to its phase.
 */
function createAgentRuntime() {
  const runtime = createDefaultRuntime();

  runtime.registerAgent(new IngestionAgent(), LearningPhase.INGESTION);
  runtime.registerAgent(new KnowledgeExtractionAgent(), LearningPhase.KNOWLEDGE_EXTRACTION);
  runtime.registerAgent(new WeightageAnalysisAgent(), LearningPhase.WEIGHTAGE_ANALYSIS);
  runtime.registerAgent(new RoadmapAgent(), LearningPhase.ROADMAP_GENERATION);
  runtime.registerAgent(new TeachingAgent(), LearningPhase.TEACHING);
  runtime.registerAgent(new DoubtAgent(), LearningPhase.DOUBT_RESOLUTION);
  runtime.registerAgent(new QuizAgent(), LearningPhase.QUIZ);
  runtime.registerAgent(new EvaluationAgent(), LearningPhase.EVALUATION);
  runtime.registerAgent(new AdaptiveAgent(), LearningPhase.ADAPTATION);

  return runtime;
}

// Shared singleton used by the route handlers.
const agentRuntime = createAgentRuntime();

module.exports = { agentRuntime, createAgentRuntime };
