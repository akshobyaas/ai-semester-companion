const OpenAI = require("openai");

/**
 * Translates an error thrown by the LLM provider into an HTTP status and a
 * message that is safe and useful to show a student. Returns null when the
 * error isn't an LLM-provider error, so callers can fall through to their
 * normal handling.
 */
function describeLlmError(err) {
  if (!err) return null;

  if (err instanceof OpenAI.APIConnectionError) {
    return { status: 503, message: "Could not reach the AI provider. Please try again shortly." };
  }

  if (err instanceof OpenAI.APIError) {
    switch (err.status) {
      case 429:
        return {
          status: 429,
          message:
            "The AI provider's rate limit or daily quota has been reached. Please wait a bit and try again.",
        };
      case 401:
      case 403:
        return {
          status: 502,
          message: "The AI provider rejected the server's API key. Check OPENAI_API_KEY in server/.env.",
        };
      case 404:
        return {
          status: 502,
          message: "The configured AI model was not found. Check OPENAI_MODEL and OPENAI_BASE_URL in server/.env.",
        };
      case 400:
        return {
          status: 502,
          message: "The AI provider rejected the request (the input may be too large for the model).",
        };
      default:
        return { status: 502, message: "The AI provider returned an error. Please try again." };
    }
  }

  return null;
}

module.exports = { describeLlmError };
