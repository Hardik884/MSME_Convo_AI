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
  ) {
    super(message);
  }
}

const provider = () => (process.env.AI_PROVIDER ?? "gemini").toLowerCase();

// Stable Gemini models with no announced shutdown and a free tier (checked December 2026).
const GEMINI_MODEL = "gemini-3.8-flash";
const GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";
const GEMINI_EMBED_MODEL = "gemini-embedding-2";

function model(): string {
  if (process.env.AI_MODEL) return process.env.AI_MODEL;
  return provider() === "groq" ? "llama-3.3-70b-versatile" : GEMINI_MODEL;
}

/** Gemini models to try in order: the main one, then a lighter one when the free quota is busy. */
function geminiModels(): string[] {
  const main = provider() === "gemini" ? model() : GEMINI_MODEL;
  const fallback = process.env.AI_FALLBACK_MODEL || GEMINI_FALLBACK_MODEL;
  return fallback === main || fallback === "none" ? [main] : [main, fallback];
}

/** Calls a Gemini endpoint (e.g. ":generateContent"), moving to the fallback model on a quota error. */
async function callGemini(action: string, body: string): Promise<Response> {
  const models = geminiModels();
  for (let i = 0; ; i++) {
    try {
      return await call(`${GEMINI}/models/${models[i]}${action}`, { method: "POST", headers: geminiHeaders(), body });
    } catch (err) {
      if (!(err instanceof AIError) || err.status !== 429 || i === models.length - 1) throw err;
      console.warn(`${models[i]} quota busy; trying ${models[i + 1]}`);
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
async function call(url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init);
    if (res.ok) return res;
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < 2) {
      await sleep(1500 * 2 ** attempt);
      continue;
    }
    const body = await res.text().catch(() => "");
    console.error(`AI provider error ${res.status}: ${body.slice(0, 500)}`);
    if (res.status === 429) {
      throw new AIError("The free AI quota is busy right now. Please wait a minute and try again.", 429);
    }
    throw new AIError(`The AI service returned an error (${res.status}). Please try again.`);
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

function geminiBody(o: GenerateOptions) {
  return JSON.stringify({
    systemInstruction: { parts: [{ text: o.system }] },
    contents: mergeTurns(o.messages).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    generationConfig: {
      temperature: o.temperature ?? 0.4,
      ...(o.json ? { responseMimeType: "application/json" } : {}),
    },
  });
}

function geminiText(data: unknown): string {
  const d = data as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return d.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

const geminiHeaders = () => ({ "content-type": "application/json", "x-goog-api-key": key("GEMINI_API_KEY") });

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
  const res = await callGemini(":generateContent", geminiBody(o));
  return geminiText(await res.json());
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

/** Streams reply text chunks. */
export async function* streamText(o: GenerateOptions): AsyncGenerator<string> {
  const isGroq = provider() === "groq";
  const res = isGroq
    ? await call(`${GROQ}/chat/completions`, { method: "POST", headers: groqHeaders(), body: groqBody(o, true) })
    : await callGemini(":streamGenerateContent?alt=sse", geminiBody(o));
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
  const res = await callGemini(
    ":generateContent",
    JSON.stringify({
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
    }),
  );
  return geminiText(await res.json());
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
  try {
    const res = await call(`${GEMINI}/models/${embedModel}:batchEmbedContents`, {
      method: "POST",
      headers: geminiHeaders(),
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: `models/${embedModel}`,
          ...embedInput(embedModel, text, taskType),
          outputDimensionality: EMBED_DIM,
        })),
      }),
    });
    const data = (await res.json()) as { embeddings?: { values: number[] }[] };
    return data.embeddings?.map((e) => normalize(e.values)) ?? null;
  } catch (err) {
    console.error("Embedding failed; continuing without it", err);
    return null;
  }
}

// Truncated embeddings are re-normalised before cosine search (gemini-embedding-2 already does this).
function normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}
