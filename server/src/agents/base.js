/**
 * Base agent framework: AgentContext (shared state threaded through every
 * agent call), AgentResult, and BaseAgent.
 */

const { describeLlmError } = require("../services/llmErrors");

const AgentStatus = Object.freeze({
  IDLE: "idle",
  RUNNING: "running",
  COMPLETED: "completed",
  FAILED: "failed",
  WAITING: "waiting",
});

function log(event, fields = {}) {
  // Minimal console logger. Swap for pino/winston if structured log
  // aggregation becomes a real need.
  console.log(`[agent] ${event}`, fields);
}

/**
 * Shared state object threaded through every agent call. `set()` also
 * appends a history entry; runtime.js's executeAgent() relies on this,
 * calling context.set() once per key in an agent's result.data.
 */
class AgentContext {
  constructor({ userId = "", courseId = "", topicId = "" } = {}) {
    this.userId = userId;
    this.courseId = courseId;
    this.topicId = topicId;
    this.data = {};
    this.history = [];
    this.metadata = {};
  }

  set(key, value) {
    this.data[key] = value;
    this.history.push({
      action: "set",
      key,
      timestamp: new Date().toISOString(),
    });
  }

  get(key, defaultValue = null) {
    return key in this.data ? this.data[key] : defaultValue;
  }

  toDict() {
    return {
      user_id: this.userId,
      course_id: this.courseId,
      topic_id: this.topicId,
      data: this.data,
      metadata: this.metadata,
    };
  }
}

/**
 * Outcome of an agent run. A plain class, since agents construct these
 * directly (`new AgentResult({...})`).
 */
class AgentResult {
  constructor({ success, data = {}, error = null, nextAgent = null, metadata = {} } = {}) {
    this.success = success;
    this.data = data;
    this.error = error;
    this.nextAgent = nextAgent;
    this.metadata = metadata;
  }
}

/**
 * Subclasses implement execute(context). run() never throws: any exception
 * inside execute() (or the pre/post hooks) is converted into a failed
 * AgentResult, so callers can treat "agent blew up" and "agent failed" the
 * same way without a try/catch at every call site. LLM provider errors
 * (quota, bad key, ...) get a readable message and an `httpStatus` in
 * result.metadata that routes can pass straight through.
 */
class BaseAgent {
  constructor(name, description = "") {
    if (new.target === BaseAgent) {
      throw new TypeError("BaseAgent is abstract — subclass it and implement execute()");
    }
    this.name = name;
    this.description = description;
    this.status = AgentStatus.IDLE;
  }

  // eslint-disable-next-line no-unused-vars
  async execute(context) {
    throw new Error(`${this.name}.execute() not implemented`);
  }

  async preExecute(context) {
    this.status = AgentStatus.RUNNING;
    log("agent_starting", { agent: this.name, context_keys: Object.keys(context.data) });
    return true;
  }

  async postExecute(context, result) {
    this.status = result.success ? AgentStatus.COMPLETED : AgentStatus.FAILED;
    log("agent_completed", { agent: this.name, success: result.success, error: result.error });
  }

  async run(context) {
    try {
      const shouldRun = await this.preExecute(context);
      if (!shouldRun) {
        return new AgentResult({ success: true, data: { skipped: true } });
      }

      const result = await this.execute(context);
      await this.postExecute(context, result);
      return result;
    } catch (e) {
      this.status = AgentStatus.FAILED;
      log("agent_error", { agent: this.name, error: e.message });
      const llmError = describeLlmError(e);
      return new AgentResult({
        success: false,
        error: llmError ? llmError.message : e.message,
        metadata: llmError ? { httpStatus: llmError.status } : {},
      });
    }
  }
}

module.exports = { AgentStatus, AgentContext, AgentResult, BaseAgent, log };
