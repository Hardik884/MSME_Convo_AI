import { citedSources, dropUnknownCitations, linkCitations, normalizeCitations, stripCitations } from "@/lib/ai/citations";
import { describe, expect, it } from "vitest";
import { ExtractionSchema, ProblemsSchema, SolutionsSchema } from "@/lib/ai/schemas";
import { parseJSONLoose, splitSuggestions, SUGGESTION_MARKER, visibleStreamText } from "@/lib/ai/parse";
import { normalizeProfile, overallCompleteness, setField, weakestSections } from "@/lib/profile";
import { embedInput } from "@/lib/ai/embed-input";

describe("ExtractionSchema", () => {
  it("accepts a typical model reply and coerces values", () => {
    const r = ExtractionSchema.parse({
      facts: [{ section: "economics", statement: "Pays ₹200/kg for soap base", value: 200, unit: "₹/kg", confidence: "0.9" }],
      proposals: [{ section: "economics", field: "major_costs", new_value: "Soap base ₹200/kg", reason: "stated" }],
      outcome: null,
    });
    expect(r.facts[0].value).toBe("200");
    expect(r.facts[0].confidence).toBe(0.9);
    expect(r.proposals).toHaveLength(1);
  });

  it("drops invalid items instead of failing", () => {
    const r = ExtractionSchema.parse({
      facts: [{ section: "nonsense", statement: "x" }, { section: "business", statement: "Makes herbal soap" }],
      proposals: "not an array",
    });
    expect(r.facts).toHaveLength(1);
    expect(r.proposals).toEqual([]);
    expect(r.outcome).toBeNull();
  });

  it("parses a reported outcome", () => {
    const r = ExtractionSchema.parse({
      facts: [],
      proposals: [],
      outcome: { problem_id: null, what_happened: "Switched supplier, saves ₹20/kg", result: "worked" },
    });
    expect(r.outcome?.result).toBe("worked");
  });
});

describe("Problems and solutions schemas", () => {
  it("clamps severity/priority and defaults evidence", () => {
    const r = ProblemsSchema.parse({ problems: [{ title: "High input cost", severity: 9, priority: "4" }] });
    expect(r.problems[0].severity).toBe(3);
    expect(r.problems[0].priority).toBe(4);
    expect(r.problems[0].evidence_fact_ids).toEqual([]);
  });

  it("fills missing solution fields", () => {
    const r = SolutionsSchema.parse({ solutions: [{ title: "Bulk buying via SHG" }] });
    expect(r.solutions[0].source_urls).toEqual([]);
    expect(r.summary).toBe("");
  });
});

describe("parse helpers", () => {
  it("parses fenced JSON", () => {
    expect(parseJSONLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJSONLoose('Here you go: {"a":2} thanks')).toEqual({ a: 2 });
  });

  it("splits suggestions from the reply", () => {
    const full = `Noted.\n${SUGGESTION_MARKER}[{"label":"Find suppliers","prompt":"Find cheaper suppliers"}]`;
    const r = splitSuggestions(full);
    expect(r.text).toBe("Noted.");
    expect(r.suggestions[0].label).toBe("Find suppliers");
  });

  it("hides a partially streamed marker", () => {
    expect(visibleStreamText("Hello <<AC")).toBe("Hello ");
    expect(visibleStreamText("Hello <<ACTIONS>>[")).toBe("Hello ");
    expect(visibleStreamText("Hello")).toBe("Hello");
  });
});

describe("profile", () => {
  it("normalises and computes completeness", () => {
    let p = normalizeProfile({});
    expect(overallCompleteness(p)).toBe(0);
    p = setField(p, "business", "what_it_does", "Herbal soap");
    expect(p.business.completeness).toBe(20);
    expect(weakestSections(p, 1)[0]).not.toBe("business");
  });
});

describe("embedInput", () => {
  it("uses taskType for gemini-embedding-001", () => {
    expect(embedInput("gemini-embedding-001", "soap base", "RETRIEVAL_QUERY")).toEqual({
      content: { parts: [{ text: "soap base" }] },
      taskType: "RETRIEVAL_QUERY",
    });
  });
  it("uses text prefixes for gemini-embedding-2", () => {
    expect(embedInput("gemini-embedding-2", "soap base", "RETRIEVAL_QUERY")).toEqual({
      content: { parts: [{ text: "task: search result | query: soap base" }] },
    });
    expect(embedInput("gemini-embedding-2", "Pays ₹200/kg", "RETRIEVAL_DOCUMENT")).toEqual({
      content: { parts: [{ text: "title: none | text: Pays ₹200/kg" }] },
    });
  });
});

describe("citations", () => {
  const sources = ["S1", "S2", "S3"].map((id) => ({ id, kind: "fact" as const, label: id, text: id }));
  it("keeps only the sources a reply cites", () => {
    expect(citedSources("Pays ₹200/kg [S3]. Sells 30 kg [S1][S3].", sources).map((s) => s.id)).toEqual(["S1", "S3"]);
    expect(citedSources("No sources, and [S9] does not exist.", sources)).toEqual([]);
  });
  it("removes ids from text that leaves the chat, and links them in the chat", () => {
    expect(stripCitations("Pays ₹200/kg [S3]. Sells 30 kg [S1][S2].")).toBe("Pays ₹200/kg. Sells 30 kg.");
    expect(linkCitations("Pays ₹200/kg [S3].")).toBe("Pays ₹200/kg [3](#source-S3).");
  });
});

describe("made-up citations", () => {
  it("are removed so every number shown can be opened", () => {
    const sources = [{ id: "S1", kind: "fact" as const, label: "", text: "" }];
    expect(dropUnknownCitations("Pays ₹200/kg [S4]. Sells 30 kg [S1].", sources)).toBe("Pays ₹200/kg. Sells 30 kg [S1].");
  });
});

describe("grouped citations", () => {
  it("are split so each number can be opened", () => {
    expect(normalizeCitations("Uses 30 kg [S2, S3]. Pays [S4;5].")).toBe("Uses 30 kg [S2][S3]. Pays [S4][S5].");
    const sources = ["S2", "S3"].map((id) => ({ id, kind: "fact" as const, label: id, text: id }));
    expect(citedSources("₹6,000 a month [S2, S3].", sources).map((s) => s.id)).toEqual(["S2", "S3"]);
    expect(linkCitations("x [S2, S3]")).toBe("x [2](#source-S2)[3](#source-S3)");
  });
});
