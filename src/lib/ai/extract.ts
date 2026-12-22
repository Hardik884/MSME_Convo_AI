import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSection, type Profile } from "@/lib/profile";
import type { Problem } from "@/lib/types";
import { embed, generateJSON } from "./provider";
import { extractionSystem } from "./prompts";
import { annotateAmounts } from "@/lib/indian-numbers";
import { ExtractionSchema, type Extraction } from "./schemas";

export type ExtractionResult = {
  factCount: number;
  proposalCount: number;
  outcomeRecorded: boolean;
};

/**
 * Capability 1 + 2: turns a user message into facts (with embeddings) and pending
 * profile proposals, and records reported outcomes (capability 7).
 */
export async function extractAndSave(
  db: SupabaseClient,
  args: {
    enterpriseId: string;
    messageId: string;
    text: string;
    profile: Profile;
    contextText: string;
    problems: Problem[];
    /** false when the outcome is being recorded explicitly by the caller. */
    allowOutcome?: boolean;
  },
): Promise<ExtractionResult> {
  const result: Extraction = await generateJSON(ExtractionSchema, {
    system: extractionSystem(),
    messages: [
      {
        role: "user",
        content: `${args.contextText}\n\nNEW MESSAGE FROM THE USER:\n"""${annotateAmounts(args.text)}"""\n\nReturn the JSON.`,
      },
    ],
  });

  const source = { source_message_id: args.messageId };
  await saveFacts(db, args.enterpriseId, result.facts, source);
  const proposalCount = await saveProposals(db, args.enterpriseId, result.proposals, args.profile, source);

  let outcomeRecorded = false;
  if (result.outcome && args.allowOutcome !== false) {
    const problem = args.problems.find((p) => p.id === result.outcome?.problem_id);
    await recordOutcome(db, {
      enterpriseId: args.enterpriseId,
      problemId: problem?.id ?? null,
      solutionId: null,
      what_happened: result.outcome.what_happened,
      result: result.outcome.result,
      learnings: result.outcome.learnings,
    });
    outcomeRecorded = true;
  }

  return { factCount: result.facts.length, proposalCount, outcomeRecorded };
}

/** Where a fact or proposal came from: a chat message or an uploaded document. */
type Source = { source_message_id?: string; source_document_id?: string };

/** Saves facts with embeddings for later retrieval. */
export async function saveFacts(db: SupabaseClient, enterpriseId: string, facts: Extraction["facts"], source: Source) {
  if (!facts.length) return;
  const vectors = await embed(facts.map((f) => f.statement));
  await db.from("facts").insert(
    facts.map((f, i) => ({
      enterprise_id: enterpriseId,
      section: f.section,
      statement: f.statement,
      value: f.value,
      unit: f.unit,
      confidence: f.confidence,
      ...source,
      embedding: vectors?.[i] ? JSON.stringify(vectors[i]) : null,
    })),
  );
}

/** Saves profile proposals for the user's review; returns how many were saved. */
export async function saveProposals(
  db: SupabaseClient,
  enterpriseId: string,
  list: Extraction["proposals"],
  profile: Profile,
  source: Source,
): Promise<number> {
  const proposals = cleanProposals(list, profile);
  if (!proposals.length) return 0;
  // A newer proposal for the same field replaces an older pending one.
  for (const p of proposals) {
    await db
      .from("profile_proposals")
      .delete()
      .eq("enterprise_id", enterpriseId)
      .eq("status", "pending")
      .eq("section", p.section)
      .eq("field", p.field);
  }
  await db.from("profile_proposals").insert(
    proposals.map((p) => ({
      enterprise_id: enterpriseId,
      section: p.section,
      field: p.field,
      old_value: profile[p.section].fields[p.field] ?? null,
      new_value: p.new_value,
      reason: p.reason || null,
      ...source,
    })),
  );
  return proposals.length;
}

export function cleanProposals(list: Extraction["proposals"], profile: Profile) {
  const seen = new Set<string>();
  return list
    .map((p) => ({ ...p, field: p.field.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") }))
    .filter((p) => {
      if (!isSection(p.section) || !p.field) return false;
      const key = `${p.section}.${p.field}`;
      if (seen.has(key)) return false;
      seen.add(key);
      const current = profile[p.section].fields[p.field];
      return !current || current.trim().toLowerCase() !== p.new_value.trim().toLowerCase();
    });
}

const STATUS_AFTER: Record<string, string | null> = {
  worked: "resolved",
  partly: "solving",
  failed: "investigating",
  unknown: null,
};

/** Capability 7: saves an outcome and moves the related problem along. */
export async function recordOutcome(
  db: SupabaseClient,
  o: {
    enterpriseId: string;
    problemId: string | null;
    solutionId: string | null;
    what_happened: string;
    result: "worked" | "partly" | "failed" | "unknown";
    learnings: string | null;
  },
) {
  await db.from("outcomes").insert({
    enterprise_id: o.enterpriseId,
    problem_id: o.problemId,
    solution_id: o.solutionId,
    what_happened: o.what_happened,
    result: o.result,
    learnings: o.learnings,
  });
  const next = STATUS_AFTER[o.result];
  if (o.problemId && next) await db.from("problems").update({ status: next }).eq("id", o.problemId);
}

