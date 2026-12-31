import "server-only";
import { embedInput } from "./embed-input";
import type { z } from "zod";
import { parseJSONLoose } from "./parse";

// Every LLM call in the app goes through this file.
// AI_PROVIDER=gemini (default) or groq. Models come from AI_MODEL / AI_FALLBACK_MODEL / AI_EMBED_MODEL.

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type GenerateOptions = {
  system: string;
  messages: ChatTurn[];
  temperature?: number;
  json?: boolean;
};

export class AIError extends Error {
  constructor(
    message: string,
    public status = 502,
    /** For quota errors: when the provider says to try again. */
    public retryAfterMs?: number,
  ) {
    super(message);
  }
}

const provider = () => (process.env.AI_PROVIDER ?? "gemini").toLowerCase();

// Stable Gemini models with no announced shutdown and a free tier (checked December 2026).
// Light models: they answer in 1-2 seconds, while the bigger Flash models think for long and allow
// only 20 free requests a day. Each model has its own free quota, so two of them share the load.
const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_FALLBACK_MODEL = "gemini-3.1-flash-lite";
// When both light models are busy: every other capable model with a free quota, best first (tried on
// real chat and note-saving tasks, December 2026). The bigger models allow about 20 requests a day
// each. The Gemma models are weaker but allow 14,400 a day, so they are the safety net at the end.
const GEMINI_LAST_RESORT = [
  "gemini-3-flash-preview",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-helium",
  "gemini-4-hydrogen",
  "gemma-4-31b-it",
  "gemma-4-26b-a4b-it",
];

/** How long a model may take to start its reply before the next model is tried. */
const FIRST_WORD_MS = 12_000;
/** How long a whole non-streamed answer may take before the next model is tried. */
const ANSWER_MS = 45_000;
/** All models together may take this many times the limit for one, so a long list never means a long wait. */
const MAX_WAITS = 3;

/** Model + key pairs that recently said they are out of quota or overloaded, and until when (per server). */
const busyUntil = new Map<string, number>();

/**
 * The Gemini keys to use, in order. GEMINI_BACKUP_API_KEY (optional) is only used once every model
 * is busy on GEMINI_API_KEY. It is meant for a Google project with billing turned on.
 */
function geminiKeys(): { name: string; value: string }[] {
  return ["GEMINI_API_KEY", "GEMINI_BACKUP_API_KEY"]
    .map((name) => ({ name, value: process.env[name]?.trim() ?? "" }))
    .filter((k) => k.value);
}
const GEMINI_EMBED_MODEL = "gemini-embedding-2";

function model(): string {
  if (process.env.AI_MODEL) return process.env.AI_MODEL;
  return provider() === "groq" ? "llama-3.3-70b-versatile" : GEMINI_MODEL;
}

/**
 * Gemini models to try in order: the main one, then the backups (AI_FALLBACK_MODEL, a comma-separated
 * list, or "none"). Skips models that are busy.
 */
function geminiModels(): string[] {
  const main = provider() === "gemini" ? model() : GEMINI_MODEL;
  const setting = process.env.AI_FALLBACK_MODEL?.trim();
  const backups =
    setting === "none" ? [] : setting ? setting.split(",").map((m) => m.trim()).filter(Boolean) : [GEMINI_FALLBACK_MODEL, ...GEMINI_LAST_RESORT];
  return [...new Set([main, ...backups])];
}

/** Every model with the main key, then every model with the backup key. Skips pairs that are busy. */
function geminiAttempts() {
  const keys = geminiKeys();
  if (!keys.length) key("GEMINI_API_KEY"); // throws the "not set" error
  const all = keys.flatMap((k) => geminiModels().map((model) => ({ model, key: k, id: `${k.name}:${model}` })));
  const ready = all.filter((a) => (busyUntil.get(a.id) ?? 0) <= Date.now());
  return ready.length ? ready : all;
}

/**
 * Runs `run` with each Gemini model in turn. A model that is out of quota, overloaded or too slow
 * (no answer within `timeoutMs`) is left at once for the next one, instead of waiting and retrying,
 * and is skipped for a while. Only the last model is retried.
 */
async function withGeminiModels<T>(
  timeoutMs: number,
  run: (
    model: string,
    url: (action: string) => string,
    signal: AbortSignal,
    retries: number,
    headers: Record<string, string>,
  ) => Promise<T>,
): Promise<T> {
  const attempts = geminiAttempts();
  const deadline = Date.now() + timeoutMs * MAX_WAITS;
  let quotaError: AIError | undefined;
  for (let i = 0; ; i++) {
    const { model, key: apiKey, id } = attempts[i];
    const last = i === attempts.length - 1;
    const ctrl = new AbortController();
    const left = deadline - Date.now();
    const timer = setTimeout(() => ctrl.abort(), last ? left : Math.min(timeoutMs, left));
    try {
      return await run(model, (action) => `${GEMINI}/models/${model}${action}`, ctrl.signal, last ? 2 : 0, geminiHeaders(apiKey.value));
    } catch (err) {
      const status = ctrl.signal.aborted ? 504 : err instanceof AIError ? err.status : 0;
      if (status === 429 && err instanceof AIError) quotaError = err;
      if (status === 429 || status === 404 || status >= 500) {
        // 404: the model was retired.
        const wait = status === 404 ? 6 * 3600_000 : ((err instanceof AIError && err.retryAfterMs) || 30_000);
        busyUntil.set(id, Date.now() + Math.min(Math.max(wait, 30_000), 6 * 3600_000));
      }
      // 400: this model rejected the request (e.g. a setting it does not support); another may not.
      const tryNext = status === 400 || status === 404 || status === 429 || status >= 500;
      if (last || !tryNext || Date.now() >= deadline) {
        if (tryNext && quotaError) throw quotaError; // the most useful thing to tell the user
        if (ctrl.signal.aborted) throw new AIError("The AI took too long to answer. Please try again.", 504);
        throw err;
      }
      const next = attempts[i + 1];
      const label = (a: typeof next) => (a.key.name === "GEMINI_API_KEY" ? a.model : `${a.model} (backup key)`);
      console.warn(`${label(attempts[i])} ${status === 504 ? "too slow" : `busy (${status})`}; trying ${label(next)}`);
    } finally {
      clearTimeout(timer);
    }
  }
}

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";
const GROQ = "https://api.groq.com/openai/v1";

function key(name: string): string {
  const v = process.env[name];
  if (!v) throw new AIError(`${name} is not set. Add it to .env.local (see .env.example).`, 500);
  return v;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch with retry/backoff on rate limits (429) and temporary server errors. */
async function call(url: string, init: RequestInit, retries = 2): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init);
    if (res.ok) return res;
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < retries) {
      await sleep(1500 * 2 ** attempt);
      continue;
    }
    const body = await res.text().catch(() => "");
    console.error(`AI provider error ${res.status}: ${body.slice(0, 500)}`);
    if (res.status === 429) {
      const delay = body.match(/"retryDelay":\s*"(\d+)s"/);
      throw new AIError(
        "The free AI quota is busy right now. Please wait a minute and try again.",
        429,
        delay ? Number(delay[1]) * 1000 : undefined,
      );
    }
    throw new AIError(`The AI service returned an error (${res.status}). Please try again.`, res.status >= 500 ? 502 : res.status);
  }
}

// ----------------------------------------------------------------------------- Gemini

/** Merges consecutive turns of the same role (Gemini requires alternating turns). */
export function mergeTurns(turns: ChatTurn[]): ChatTurn[] {
  const out: ChatTurn[] = [];
  for (const t of turns) {
    const last = out[out.length - 1];
    if (last && last.role === t.role) last.content += "\n\n" + t.content;
    else out.push({ ...t });
  }
  if (out[0]?.role === "assistant") out.unshift({ role: "user", content: "(conversation continues)" });
  return out;
}

/** Bigger models think at length by default; a short think is enough here, and starts the reply sooner. */
function thinkingLevel(model: string): "low" | "minimal" | undefined {
  if (/^gemini-(3(\.\d+)?-flash(-preview)?|4-[a-z]+|helium)$/.test(model)) return "low";
  if (model.startsWith("gemma-4")) return "minimal";
}

function geminiBody(o: GenerateOptions, model: string) {
  const level = thinkingLevel(model);
  return JSON.stringify({
    systemInstruction: { parts: [{ text: o.system }] },
    contents: mergeTurns(o.messages).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    generationConfig: {
      temperature: o.temperature ?? 0.4,
      ...(o.json ? { responseMimeType: "application/json" } : {}),
      ...(level ? { thinkingConfig: { thinkingLevel: level } } : {}),
    },
  });
}

function geminiText(data: unknown): string {
  const d = data as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
  // Gemma also sends its thinking, marked as `thought`; that is not part of the answer.
  return d.candidates?.[0]?.content?.parts?.map((p) => (p.thought ? "" : (p.text ?? ""))).join("") ?? "";
}

const geminiHeaders = (apiKey: string) => ({ "content-type": "application/json", "x-goog-api-key": apiKey });

// ----------------------------------------------------------------------------- Groq

function groqBody(o: GenerateOptions, stream: boolean) {
  return JSON.stringify({
    model: model(),
    temperature: o.temperature ?? 0.4,
    stream,
    ...(o.json ? { response_format: { type: "json_object" } } : {}),
    messages: [{ role: "system", content: o.system }, ...mergeTurns(o.messages)],
  });
}

const groqHeaders = () => ({ "content-type": "application/json", authorization: `Bearer ${key("GROQ_API_KEY")}` });

// ----------------------------------------------------------------------------- Public API

export async function generateText(o: GenerateOptions): Promise<string> {
  if (provider() === "groq") {
    const res = await call(`${GROQ}/chat/completions`, { method: "POST", headers: groqHeaders(), body: groqBody(o, false) });
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? "";
  }
  return withGeminiModels(ANSWER_MS, async (model, url, signal, retries, headers) => {
    const res = await call(url(":generateContent"), { method: "POST", headers, body: geminiBody(o, model), signal }, retries);
    return geminiText(await res.json());
  });
}

/** Asks for JSON matching `schema`; retries once with the validation error if it doesn't. */
export async function generateJSON<T>(schema: z.ZodType<T>, o: Omit<GenerateOptions, "json">): Promise<T> {
  let messages = o.messages;
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await generateText({ ...o, messages, json: true, temperature: o.temperature ?? 0.2 });
    try {
      const parsed = schema.safeParse(parseJSONLoose(text));
      if (parsed.success) return parsed.data;
      messages = [
        ...o.messages,
        { role: "assistant", content: text },
        { role: "user", content: `That JSON did not match the required format: ${parsed.error.message.slice(0, 800)}. Reply with corrected JSON only.` },
      ];
    } catch {
      messages = [...o.messages, { role: "assistant", content: text }, { role: "user", content: "Reply with valid JSON only." }];
    }
  }
  throw new AIError("The AI returned an answer in an unexpected format. Please try again.");
}

/** Streams reply text chunks. A Gemini model that has not started within FIRST_WORD_MS is swapped. */
export async function* streamText(o: GenerateOptions): AsyncGenerator<string> {
  if (provider() === "groq") {
    yield* textChunks(await call(`${GROQ}/chat/completions`, { method: "POST", headers: groqHeaders(), body: groqBody(o, true) }), true);
    return;
  }
  const { chunks, first } = await withGeminiModels(FIRST_WORD_MS, async (model, url, signal, retries, headers) => {
    const res = await call(url(":streamGenerateContent?alt=sse"), { method: "POST", headers, body: geminiBody(o, model), signal }, retries);
    const chunks = textChunks(res, false);
    return { chunks, first: await chunks.next() };
  });
  if (first.done) return;
  yield first.value;
  yield* chunks;
}

/** The text pieces of a streamed (server-sent events) response. */
async function* textChunks(res: Response, isGroq: boolean): AsyncGenerator<string> {
  if (!res.body) throw new AIError("No response from the AI service.");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const json = JSON.parse(payload);
        const chunk = isGroq ? (json.choices?.[0]?.delta?.content ?? "") : geminiText(json);
        if (chunk) yield chunk;
      } catch {
        // ignore keep-alive or partial lines
      }
    }
  }
}

/**
 * Reads a file the way a person would: PDF (including scanned pages), photo, or audio.
 * Uses Gemini (free tier) even when chat runs on Groq, because Groq cannot read files.
 */
export async function readFile(file: { data: Uint8Array; mimeType: string }, instruction: string): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new AIError("Reading PDFs, photos and voice notes needs GEMINI_API_KEY in .env.local.", 500);
  }
  const body = JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            { inline_data: { mime_type: file.mimeType, data: Buffer.from(file.data).toString("base64") } },
            { text: instruction },
          ],
        },
      ],
      generationConfig: { temperature: 0.1 },
    });
  return withGeminiModels(ANSWER_MS, async (model, url, signal, retries, headers) => {
    const res = await call(url(":generateContent"), { method: "POST", headers, body, signal }, retries);
    return geminiText(await res.json());
  });
}

export const EMBED_DIM = 768;

/**
 * Embeddings for memory search. Uses Gemini (free) even when chat runs on Groq,
 * because Groq has no embedding models. Returns null when no Gemini key is set,
 * so the app still works (falling back to recent facts).
 */
export async function embed(texts: string[], taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY" = "RETRIEVAL_DOCUMENT"): Promise<number[][] | null> {
  if (!process.env.GEMINI_API_KEY || texts.length === 0) return null;
  const embedModel = process.env.AI_EMBED_MODEL || GEMINI_EMBED_MODEL;
  const body = JSON.stringify({
    requests: texts.map((text) => ({
      model: `models/${embedModel}`,
      ...embedInput(embedModel, text, taskType),
      outputDimensionality: EMBED_DIM,
    })),
  });
  const keys = geminiKeys();
  for (let i = 0; i < keys.length; i++) {
    const last = i === keys.length - 1;
    try {
      const res = await call(`${GEMINI}/models/${embedModel}:batchEmbedContents`, { method: "POST", headers: geminiHeaders(keys[i].value), body }, last ? 2 : 0);
      const data = (await res.json()) as { embeddings?: { values: number[] }[] };
      return data.embeddings?.map((e) => normalize(e.values)) ?? null;
    } catch (err) {
      const busy = err instanceof AIError && (err.status === 429 || err.status >= 500);
      if (!last && busy) continue; // try the backup key
      console.error("Embedding failed; continuing without it", err);
      return null;
    }
  }
  return null;
}

// Truncated embeddings are re-normalised before cosine search (gemini-embedding-2 already does this).
function normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}
