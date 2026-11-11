const crypto = require("crypto");
const OpenAI = require("openai");
const { createClient } = require("redis");

/**
 * LLM access through the OpenAI SDK. Any provider that exposes an
 * OpenAI-compatible endpoint works by setting OPENAI_BASE_URL, OPENAI_API_KEY
 * and OPENAI_MODEL (for example Groq or Google Gemini); see server/.env.example.
 *
 * Responses are cached in Redis for an hour. Caching fails open: if Redis is
 * unreachable, requests simply skip the cache.
 */

const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const CACHE_TTL_SECONDS = 3600;

// The SDK retries 429/5xx responses with exponential backoff. Providers such
// as Gemini return short "high demand" 503 spikes, so allow a few retries
// before surfacing the error to the student.
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || "missing-api-key",
  baseURL: process.env.OPENAI_BASE_URL || undefined,
  maxRetries: parseInt(process.env.LLM_MAX_RETRIES || "4", 10),
});

let redisClient = null;
let redisConnecting = null;

async function getRedis() {
  if (redisClient) return redisClient;
  if (!redisConnecting) {
    redisClient = createClient({ url: process.env.REDIS_URL || "redis://localhost:6379" });
    redisClient.on("error", () => {
      // Swallow: every call site below wraps Redis use in try/catch, and this
      // stops unhandled 'error' events from crashing the process.
    });
    redisConnecting = redisClient.connect();
  }
  await redisConnecting;
  return redisClient;
}

function cacheKey(prompt, systemPrompt = "") {
  const content = `${OPENAI_MODEL}:${systemPrompt}:${prompt}`;
  const hash = crypto.createHash("sha256").update(content).digest("hex");
  return `llm_cache:${hash}`;
}

async function generate(
  prompt,
  {
    systemPrompt = "",
    temperature = 0.7,
    maxTokens = 2000,
    useCache = true,
    jsonMode = false,
  } = {}
) {
  const key = cacheKey(prompt, systemPrompt);

  if (useCache) {
    try {
      const r = await getRedis();
      const cached = await r.get(key);
      if (cached) return cached;
    } catch {
      // Redis unavailable: continue without the cache.
    }
  }

  const messages = [];
  if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
  messages.push({ role: "user", content: prompt });

  const params = {
    model: OPENAI_MODEL,
    messages,
    temperature,
    max_tokens: maxTokens,
  };
  if (jsonMode) params.response_format = { type: "json_object" };

  const response = await openai.chat.completions.create(params);
  const result = response.choices[0].message.content;

  if (useCache) {
    try {
      const r = await getRedis();
      await r.setEx(key, CACHE_TTL_SECONDS, result);
    } catch {
      // Redis unavailable: skip caching.
    }
  }

  return result;
}

/**
 * Generates a JSON object. If the response isn't valid JSON as-is, falls back
 * to the text between the first "{" and the last "}".
 */
async function generateJson(
  prompt,
  { systemPrompt = "", temperature = 0.3, maxTokens = 4000 } = {}
) {
  const result = await generate(prompt, {
    systemPrompt,
    temperature,
    maxTokens,
    useCache: true,
    jsonMode: true,
  });

  try {
    return JSON.parse(result);
  } catch {
    const start = result.indexOf("{");
    const end = result.lastIndexOf("}") + 1;
    if (start !== -1 && end > start) {
      return JSON.parse(result.slice(start, end));
    }
    throw new Error(`Failed to parse LLM response as JSON: ${result.slice(0, 200)}`);
  }
}

module.exports = { generate, generateJson, cacheKey };
