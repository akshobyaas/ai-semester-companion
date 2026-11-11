const OpenAI = require("openai");
const { describeLlmError } = require("../src/services/llmErrors");

describe("describeLlmError", () => {
  test("maps a 429 to a quota message", () => {
    const err = new OpenAI.RateLimitError(429, {}, "quota", new Headers());
    const out = describeLlmError(err);
    expect(out.status).toBe(429);
    expect(out.message).toMatch(/quota|rate limit/i);
  });

  test("maps a 401 to a bad-key message without leaking the key", () => {
    const err = new OpenAI.AuthenticationError(401, {}, "bad key sk-secret", new Headers());
    const out = describeLlmError(err);
    expect(out.status).toBe(502);
    expect(out.message).not.toMatch(/sk-secret/);
  });

  test("maps connection failures to 503", () => {
    const out = describeLlmError(new OpenAI.APIConnectionError({ message: "down" }));
    expect(out.status).toBe(503);
  });

  test("returns null for non-LLM errors", () => {
    expect(describeLlmError(new Error("boom"))).toBeNull();
    expect(describeLlmError(null)).toBeNull();
  });
});

describe("BaseAgent error mapping", () => {
  test("an LLM quota error becomes a failed result carrying an HTTP status", async () => {
    const { BaseAgent, AgentContext } = require("../src/agents/base");
    class QuotaAgent extends BaseAgent {
      async execute() {
        throw new OpenAI.RateLimitError(429, {}, "quota", new Headers());
      }
    }
    const result = await new QuotaAgent("quota_agent").run(new AgentContext());
    expect(result.success).toBe(false);
    expect(result.metadata.httpStatus).toBe(429);
    expect(result.error).toMatch(/quota|rate limit/i);
  });
});
