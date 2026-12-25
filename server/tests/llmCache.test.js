const http = require("http");

/**
 * Redis is optional: with no Redis running, an LLM call must still return
 * promptly instead of waiting for a connection. The LLM is a local stub server.
 */

const mockClients = [];
jest.mock("redis", () => {
  const actual = jest.requireActual("redis");
  return {
    ...actual,
    createClient: (options) => {
      const client = actual.createClient(options);
      mockClients.push(client);
      return client;
    },
  };
});

describe("LLM calls without Redis", () => {
  const savedEnv = { ...process.env };
  let llm;

  beforeAll(async () => {
    llm = http.createServer((req, res) => {
      req.resume();
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "hello" } }] }));
    });
    await new Promise((resolve) => llm.listen(0, "127.0.0.1", resolve));
    process.env.OPENAI_BASE_URL = `http://127.0.0.1:${llm.address().port}/v1`;
    process.env.REDIS_URL = "redis://127.0.0.1:1"; // nothing listens here
  });

  afterAll(async () => {
    process.env = savedEnv;
    mockClients.forEach((client) => client.destroy());
    llm.closeAllConnections();
    await new Promise((resolve) => llm.close(resolve));
  });

  test("the answer comes back when Redis is unreachable", async () => {
    const { generate } = require("../src/services/llmService");

    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve("still waiting for Redis"), 3000);
    });
    const result = await Promise.race([generate("hi"), timeout]);
    clearTimeout(timer);

    expect(result).toBe("hello");
  });
});
