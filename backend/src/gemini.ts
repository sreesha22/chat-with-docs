import { config } from "./config.js";

// The ONLY place that talks to Gemini. It adds retries, a fallback model,
// a timeout, and makes sure the API key never ends up in an error message or log.

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const MAX_ATTEMPTS = 3;
const EMBED_BATCH_SIZE = 100;
const REQUEST_TIMEOUT_MS = 60_000;
// Temporary problems worth retrying: rate limit, overloaded, server errors.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export class GeminiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function redact(text: string) {
  return text.split(config.GEMINI_API_KEY).join("[redacted]");
}

type Method = "batchEmbedContents" | "generateContent";

async function post(model: string, method: Method, body: unknown): Promise<any> {
  const url = `${BASE_URL}/models/${model}:${method}`;
  let lastError: GeminiError | undefined;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      const wait = config.GEMINI_RETRY_BASE_MS * 2 ** (attempt - 1);
      await sleep(wait + Math.random() * (wait / 2));
    }
    try {
      const res = await fetch(url, {
        method: "POST",
        // The key goes in a header, never in the URL.
        headers: { "x-goog-api-key": config.GEMINI_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await res.text();
      let json: any;
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
      if (res.ok && json) return json;

      const reason = redact(json?.error?.message ?? `HTTP ${res.status}`);
      const retryable = RETRYABLE_STATUS.has(res.status);
      lastError = new GeminiError(`Gemini request failed (${res.status}): ${reason}`, res.status, retryable);
      if (!retryable) throw lastError;
    } catch (err) {
      if (err instanceof GeminiError && !err.retryable) throw err;
      // Network problem or timeout: also worth retrying.
      if (!(err instanceof GeminiError)) {
        lastError = new GeminiError("Gemini request failed: network error or timeout", undefined, true);
      }
    }
  }
  throw lastError!;
}

function normalize(values: number[]): number[] {
  // Google asks for re-normalising vectors that were shortened to fewer numbers.
  const length = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0)) || 1;
  return values.map((v) => v / length);
}

// Turns texts into vectors. Use "document" for chunks you store, "query" for the user's question.
export async function embedTexts(texts: string[], kind: "document" | "query"): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBED_BATCH_SIZE);
    const json = await post(config.GEMINI_EMBED_MODEL, "batchEmbedContents", {
      requests: batch.map((text) => ({
        model: `models/${config.GEMINI_EMBED_MODEL}`,
        content: { parts: [{ text }] },
        taskType: kind === "document" ? "RETRIEVAL_DOCUMENT" : "RETRIEVAL_QUERY",
        outputDimensionality: config.EMBED_DIM,
      })),
    });
    const embeddings = json.embeddings;
    if (!Array.isArray(embeddings) || embeddings.length !== batch.length) {
      throw new GeminiError("Gemini returned an unexpected number of embeddings");
    }
    for (const e of embeddings) {
      if (!Array.isArray(e.values) || e.values.length !== config.EMBED_DIM) {
        throw new GeminiError("Gemini returned an embedding of the wrong size");
      }
      vectors.push(normalize(e.values));
    }
  }
  return vectors;
}

function extractText(json: any): string {
  if (json.promptFeedback?.blockReason) {
    throw new GeminiError("The request was blocked by the model provider");
  }
  const parts: Array<{ text?: string }> = json.candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((p) => p.text ?? "").join("");
  if (!text.trim()) throw new GeminiError("The model returned an empty answer");
  return text;
}

// Asks the chat model. Returns which model answered, so we can record it.
// Falls back to the second model only for temporary problems (overload, rate limit, network).
export async function generateText(opts: { system: string; prompt: string }): Promise<{ text: string; model: string }> {
  const models = [config.GEMINI_CHAT_MODEL, config.GEMINI_FALLBACK_MODEL].filter((m): m is string => !!m);
  let lastError: unknown;
  for (const model of models) {
    try {
      const json = await post(model, "generateContent", {
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: "user", parts: [{ text: opts.prompt }] }],
        generationConfig: { temperature: 0 },
      });
      return { text: extractText(json), model };
    } catch (err) {
      lastError = err;
      if (!(err instanceof GeminiError) || !err.retryable) throw err;
      console.warn(`Gemini model ${model} is unavailable, trying the next one if there is one`);
    }
  }
  throw lastError;
}
