import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// A fake Gemini: each model answers as told in `behaviour`.
type Behaviour = "ok" | "quota" | "overloaded" | "hang";
let behaviour: Record<string, Behaviour> = {};
let calls: string[] = [];
const bodies: Record<string, string> = {};

function sse(text: string) {
  return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`);
}

beforeEach(() => {
  vi.resetModules();
  calls = [];
  process.env.GEMINI_API_KEY = "test";
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const model = url.match(/models\/([^:]+)/)![1];
    calls.push(model);
    bodies[model] = String(init.body);
    const b = behaviour[model] ?? "ok";
    if (b === "quota") return Promise.resolve(new Response('{"error":{"details":[{"retryDelay": "600s"}]}}', { status: 429 }));
    if (b === "overloaded") return Promise.resolve(new Response("{}", { status: 503 }));
    if (b === "hang")
      return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    return Promise.resolve(url.includes("stream") ? sse(`from ${model}`) : Response.json({ candidates: [{ content: { parts: [{ text: `from ${model}` }] } }] }));
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function streamAll() {
  const { streamText } = await import("@/lib/ai/provider");
  let out = "";
  for await (const c of streamText({ system: "s", messages: [{ role: "user", content: "hi" }] })) out += c;
  return out;
}

describe("AI model switching", () => {
  it("moves to the second model at once when the first is out of quota, and then skips it", async () => {
    behaviour = { "gemini-3.5-flash-lite": "quota" };
    const { generateText } = await import("@/lib/ai/provider");
    const t0 = Date.now();
    expect(await generateText({ system: "s", messages: [{ role: "user", content: "hi" }] })).toBe("from gemini-3.1-flash-lite");
    expect(Date.now() - t0).toBeLessThan(500); // no waiting and retrying
    calls = [];
    expect(await generateText({ system: "s", messages: [{ role: "user", content: "hi" }] })).toBe("from gemini-3.1-flash-lite");
    expect(calls).toEqual(["gemini-3.1-flash-lite"]);
  });

  it("uses the bigger models, thinking briefly, when both light models are out of quota", async () => {
    behaviour = { "gemini-3.5-flash-lite": "quota", "gemini-3.1-flash-lite": "quota" };
    expect(await streamAll()).toBe("from gemini-3.8-flash");
    expect(JSON.parse(bodies["gemini-3.8-flash"]).generationConfig.thinkingConfig).toEqual({ thinkingLevel: "low" });
    expect(JSON.parse(bodies["gemini-3.5-flash-lite"]).generationConfig.thinkingConfig).toBeUndefined();
  });

  it("moves on when a model is overloaded", async () => {
    behaviour = { "gemini-3.5-flash-lite": "overloaded" };
    expect(await streamAll()).toBe("from gemini-3.1-flash-lite");
  });

  it("moves on when a model is too slow to start its reply", async () => {
    vi.useFakeTimers();
    behaviour = { "gemini-3.5-flash-lite": "hang" };
    const reply = streamAll();
    await vi.advanceTimersByTimeAsync(12_500);
    expect(await reply).toBe("from gemini-3.1-flash-lite");
  });
});
