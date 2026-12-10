import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../src/config.js";
import { embedTexts, generateText, GeminiError } from "../src/gemini.js";

// These tests never call the real Gemini: fetch is replaced with a fake.
type Reply = { status: number; body: unknown };
function fakeFetch(...replies: Reply[]) {
  const fn = vi.fn();
  for (const r of replies) fn.mockResolvedValueOnce(new Response(JSON.stringify(r.body), { status: r.status }));
  vi.stubGlobal("fetch", fn);
  return fn;
}
const vec = (n = config.EMBED_DIM) => Array.from({ length: n }, (_, i) => (i % 7) + 1);
const embedReply = (count: number): Reply => ({
  status: 200,
  body: { embeddings: Array.from({ length: count }, () => ({ values: vec() })) },
});
const chatReply = (text: string): Reply => ({
  status: 200,
  body: { candidates: [{ content: { parts: [{ text }] } }] },
});
const overloaded: Reply = { status: 503, body: { error: { message: "high demand" } } };

afterEach(() => vi.unstubAllGlobals());

describe("embedTexts", () => {
  it("returns normalised vectors of the right size and sends the right settings", async () => {
    const fetchFn = fakeFetch(embedReply(2));
    const out = await embedTexts(["a", "b"], "document");
    expect(out).toHaveLength(2);
    expect(out[0]).toHaveLength(config.EMBED_DIM);
    const length = Math.sqrt(out[0].reduce((s, v) => s + v * v, 0));
    expect(length).toBeCloseTo(1, 5);

    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).not.toContain(config.GEMINI_API_KEY); // key never in the URL
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(config.GEMINI_API_KEY);
    const sent = JSON.parse(init.body as string);
    expect(sent.requests[0].taskType).toBe("RETRIEVAL_DOCUMENT");
    expect(sent.requests[0].outputDimensionality).toBe(config.EMBED_DIM);
  });

  it("uses the query task type for questions", async () => {
    const fetchFn = fakeFetch(embedReply(1));
    await embedTexts(["what is the notice period?"], "query");
    expect(JSON.parse(fetchFn.mock.calls[0][1].body as string).requests[0].taskType).toBe("RETRIEVAL_QUERY");
  });

  it("splits more than 100 texts into several requests", async () => {
    const fetchFn = fakeFetch(embedReply(100), embedReply(50));
    const out = await embedTexts(Array.from({ length: 150 }, (_, i) => `text ${i}`), "document");
    expect(out).toHaveLength(150);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("rejects an answer with the wrong number of vectors or the wrong size", async () => {
    fakeFetch(embedReply(1));
    await expect(embedTexts(["a", "b"], "document")).rejects.toThrow(GeminiError);
    fakeFetch({ status: 200, body: { embeddings: [{ values: vec(10) }] } });
    await expect(embedTexts(["a"], "document")).rejects.toThrow(/wrong size/);
  });

  it("does nothing for an empty list", async () => {
    const fetchFn = fakeFetch();
    expect(await embedTexts([], "document")).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("retries", () => {
  it("retries a temporary failure and then succeeds", async () => {
    const fetchFn = fakeFetch(overloaded, embedReply(1));
    const out = await embedTexts(["a"], "document");
    expect(out).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("does not retry a permanent failure such as a bad key", async () => {
    const fetchFn = fakeFetch({ status: 403, body: { error: { message: "API key not valid" } } });
    await expect(embedTexts(["a"], "document")).rejects.toThrow(/403/);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("gives up after 3 attempts", async () => {
    const fetchFn = fakeFetch(overloaded, overloaded, overloaded);
    await expect(embedTexts(["a"], "document")).rejects.toThrow(/503/);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("never puts the API key into an error message", async () => {
    fakeFetch({ status: 400, body: { error: { message: `bad request for key ${config.GEMINI_API_KEY}` } } });
    const err = await embedTexts(["a"], "document").catch((e) => e as Error);
    expect(err.message).not.toContain(config.GEMINI_API_KEY);
    expect(err.message).toContain("[redacted]");
  });
});

describe("generateText", () => {
  it("returns the answer and the model that gave it", async () => {
    fakeFetch(chatReply("ready"));
    const out = await generateText({ system: "s", prompt: "p" });
    expect(out).toEqual({ text: "ready", model: config.GEMINI_CHAT_MODEL });
  });

  it("sends the system rules separately from the prompt, with temperature 0", async () => {
    const fetchFn = fakeFetch(chatReply("ok"));
    await generateText({ system: "RULES", prompt: "QUESTION" });
    const sent = JSON.parse(fetchFn.mock.calls[0][1].body as string);
    expect(sent.systemInstruction.parts[0].text).toBe("RULES");
    expect(sent.contents[0].parts[0].text).toBe("QUESTION");
    expect(sent.generationConfig.temperature).toBe(0);
  });

  it("falls back to the second model when the first stays overloaded", async () => {
    if (!config.GEMINI_FALLBACK_MODEL) return; // only meaningful when a fallback is configured
    const fetchFn = fakeFetch(overloaded, overloaded, overloaded, chatReply("from fallback"));
    const out = await generateText({ system: "s", prompt: "p" });
    expect(out.model).toBe(config.GEMINI_FALLBACK_MODEL);
    expect(String(fetchFn.mock.calls[3][0])).toContain(config.GEMINI_FALLBACK_MODEL);
  });

  it("does not fall back on a permanent error", async () => {
    const fetchFn = fakeFetch({ status: 403, body: { error: { message: "denied" } } });
    await expect(generateText({ system: "s", prompt: "p" })).rejects.toThrow(/403/);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("rejects empty or blocked answers instead of returning nothing", async () => {
    fakeFetch({ status: 200, body: { candidates: [{ content: { parts: [{ text: "  " }] } }] } });
    await expect(generateText({ system: "s", prompt: "p" })).rejects.toThrow(/empty/);
    fakeFetch({ status: 200, body: { promptFeedback: { blockReason: "SAFETY" } } });
    await expect(generateText({ system: "s", prompt: "p" })).rejects.toThrow(/blocked/);
  });
});
