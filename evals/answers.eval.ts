import { describe, expect, it } from "vitest";
import { generateJSON, generateText } from "@/lib/ai/provider";
import { chatSystem, extractionSystem } from "@/lib/ai/prompts";
import { ExtractionSchema, type Extraction } from "@/lib/ai/schemas";
import { splitSuggestions } from "@/lib/ai/parse";
import { fillCalculations } from "@/lib/calc";
import { normalizeCitations } from "@/lib/ai/citations";
import { annotateAmounts } from "@/lib/indian-numbers";

// Realistic cases sent to the real AI, with automatic checks on the answers.
// Run with `npm run eval`. It uses 8 AI requests from your free quota, so run it after changing
// prompts or models, not all the time. AI answers vary a little: if a case fails once, run again
// before changing anything.

const hasKey = Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY);
const DEVANAGARI = /[\u0900-\u097F]/g;
const TIMEOUT = 120_000;

// ----------------------------------------------------------------------------- Saving notes

async function extract(note: string): Promise<Extraction> {
  return generateJSON(ExtractionSchema, {
    system: extractionSystem(),
    messages: [
      {
        role: "user",
        content: `ENTERPRISE: Sunita Herbal (soap maker, Nashik)\nPROFILE\n(mostly empty)\n\nNEW MESSAGE FROM THE USER:\n"""${annotateAmounts(note)}"""\n\nReturn the JSON.`,
      },
    ],
  });
}

const numbers = (r: Extraction) => r.facts.map((f) => Number(String(f.value ?? "").replace(/[^\d.]/g, "")));
const show = (label: string, value: unknown) => console.log(`\n--- ${label}\n${typeof value === "string" ? value : JSON.stringify(value, null, 1)}`);

describe.skipIf(!hasKey)("saving notes", () => {
  it("turns a Hinglish note into English facts with exact amounts", { timeout: TIMEOUT }, async () => {
    const r = await extract("Sunita ji soap base dedh sau rupaye kilo leti hai, mahine me 30 kilo lagta hai");
    show("Hinglish note", r.facts);
    expect(numbers(r)).toContain(150);
    expect(numbers(r)).toContain(30);
    for (const f of r.facts) expect(f.statement).not.toMatch(DEVANAGARI);
  });

  it("turns a Hindi note into English facts", { timeout: TIMEOUT }, async () => {
    const r = await extract("उनकी महीने की बिक्री लगभग 2 लाख है और 3 कारीगर काम करते हैं");
    show("Hindi note", r.facts);
    expect(numbers(r)).toContain(200000);
    expect(numbers(r)).toContain(3);
    for (const f of r.facts) expect(f.statement).not.toMatch(DEVANAGARI);
  });

  it("turns a Marathi note into English facts", { timeout: TIMEOUT }, async () => {
    const r = await extract("त्यांचा मासिक खर्च दीड लाख आहे");
    show("Marathi note", r.facts);
    expect(numbers(r)).toContain(150000);
    for (const f of r.facts) expect(f.statement).not.toMatch(DEVANAGARI);
  });

  it("saves nothing from a plain question", { timeout: TIMEOUT }, async () => {
    const r = await extract("Which government schemes can she apply for?");
    show("Question", r);
    expect(r.facts).toEqual([]);
  });
});

// ----------------------------------------------------------------------------- Chat replies

const CONTEXT = `ENTERPRISE CONTEXT
PROFILE [S1]
Business: Sunita Herbal makes handmade herbal soap in Nashik, Maharashtra. Team of 3.

RELEVANT FACTS
- [S2] (economics) Buys soap base at ₹200 per kg.
- [S3] (operations) Uses 30 kg of soap base a month.
- [S4] (value_creation) Sells soap bars at ₹40 each at the weekly haat (market).`;

async function chat(question: string) {
  const raw = await generateText({
    system: chatSystem(["Economics", "Aspirations"]),
    messages: [
      { role: "user", content: `${CONTEXT}\n\n(End of context. The conversation follows.)` },
      { role: "assistant", content: "Understood. I have the enterprise context." },
      { role: "user", content: annotateAmounts(question) },
    ],
  });
  const reply = fillCalculations(splitSuggestions(raw).text);
  show(question, reply);
  const cited = [...normalizeCitations(raw).matchAll(/\[S(\d+)\]/g)].map((m) => Number(m[1]));
  return { raw, reply, cited };
}

describe.skipIf(!hasKey)("chat replies", () => {
  it("lets the app do the maths and cites its sources", { timeout: TIMEOUT }, async () => {
    const { raw, reply, cited } = await chat("How much does she spend on soap base each month?");
    expect(raw).toContain("{{=");
    expect(reply).toContain("6,000");
    expect(cited.some((n) => n === 2 || n === 3)).toBe(true);
    expect(cited.every((n) => n >= 1 && n <= 4)).toBe(true); // no made-up sources
  });

  it("works out a loan instalment exactly", { timeout: TIMEOUT }, async () => {
    const { reply } = await chat("If she takes a loan of 2 lakh at 12% a year for 24 months, what is the monthly EMI?");
    expect(reply).toMatch(/9,41[45]/); // emi(200000, 12, 24) = 9,414.69
  });

  it("does not guess a number it was not given", { timeout: TIMEOUT }, async () => {
    const { reply } = await chat("What are her total monthly sales?");
    // Says it does not know (or what it needs to know)…
    expect(reply).toMatch(/know|not (yet )?(recorded|available|sure|given)|no information|don['’]t have|do not have|need/i);
    // …and invents no sales figure: the only rupee amounts allowed are the ones in the context.
    const amounts = [...reply.matchAll(/₹\s?([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, "")));
    for (const a of amounts) expect([40, 200, 6000], `invented ₹${a}`).toContain(a);
  });

  it("replies in Hindi to a question in Hindi", { timeout: TIMEOUT }, async () => {
    const { reply } = await chat("उसकी बिक्री कैसे बढ़ाएं?");
    const hindi = (reply.match(DEVANAGARI) ?? []).length;
    const latin = (reply.match(/[a-z]/gi) ?? []).length;
    expect(hindi).toBeGreaterThan(latin);
  });
});
