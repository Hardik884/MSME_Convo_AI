import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeProfile, profileToText, type Profile } from "@/lib/profile";
import { numbersToText } from "@/lib/numbers";
import { registrationsToText } from "@/lib/registrations";
import type { Enterprise, Fact, Message, MonthlyNumbers, Outcome, Output, Problem } from "@/lib/types";
import { HttpError } from "@/lib/supabase/server";
import { embed, type ChatTurn } from "./provider";

export type EnterpriseContext = {
  enterprise: Enterprise;
  profile: Profile;
  facts: Pick<Fact, "id" | "section" | "statement" | "value" | "unit">[];
  problems: Problem[];
  outcomes: Outcome[];
  history: ChatTurn[];
  /** Everything above as one text block for the prompt. */
  text: string;
};

const MAX_MESSAGE_CHARS = 1500;
const MAX_CONTEXT_CHARS = 28000; // roughly 7-8k tokens
const MAX_PASSAGE_CHARS = 1200;
const MAX_DOC_LIST = 10;
const MAX_FEEDBACK = 6;
const MAX_EXAMPLE_CHARS = 2500;

export async function loadEnterprise(db: SupabaseClient, id: string): Promise<Enterprise> {
  const { data, error } = await db.from("enterprises").select("*").eq("id", id).single();
  if (error || !data) throw new HttpError(404, "Enterprise not found.");
  return data as Enterprise;
}

/**
 * Builds the briefing the AI sees for one enterprise: basics, registrations, full profile,
 * monthly numbers, the most relevant facts and document passages for the current message,
 * relevant team-library passages, open problems, past outcomes, what happened with similar
 * enterprises, the team's feedback on earlier answers, and recent chat.
 */
export async function buildContext(
  db: SupabaseClient,
  enterpriseId: string,
  query: string,
  opts: { historyLimit?: number; factLimit?: number; documentLimit?: number } = {},
): Promise<EnterpriseContext> {
  const enterprise = await loadEnterprise(db, enterpriseId);
  const profile = normalizeProfile(enterprise.profile);
  const factLimit = opts.factLimit ?? 8;
  const documentLimit = opts.documentLimit ?? 4;
  // One query embedding is used to find both relevant facts and document passages.
  const vector = query.trim() ? ((await embed([query], "RETRIEVAL_QUERY"))?.[0] ?? null) : null;

  const [facts, documents, passages, problems, outcomes, history, numbers, library, similar, feedback] = await Promise.all([
    relevantFacts(db, enterpriseId, vector, factLimit),
    documentLimit === 0
      ? Promise.resolve([] as DocSummary[])
      : db
          .from("documents")
          .select("id, name, doc_type, summary")
          .eq("enterprise_id", enterpriseId)
          .eq("status", "ready")
          .order("created_at", { ascending: false })
          .limit(MAX_DOC_LIST)
          .then((r) => (r.data ?? []) as DocSummary[]),
    relevantPassages(db, enterpriseId, vector, documentLimit),
    db
      .from("problems")
      .select("*")
      .eq("enterprise_id", enterpriseId)
      .in("status", ["open", "investigating", "solving"])
      .order("priority", { ascending: false })
      .then((r) => (r.data ?? []) as Problem[]),
    db
      .from("outcomes")
      .select("*")
      .eq("enterprise_id", enterpriseId)
      .order("created_at", { ascending: false })
      .limit(5)
      .then((r) => (r.data ?? []) as Outcome[]),
    opts.historyLimit === 0
      ? Promise.resolve([] as Message[])
      : db
          .from("messages")
          .select("role, content, created_at")
          .eq("enterprise_id", enterpriseId)
          .order("created_at", { ascending: false })
          .limit(opts.historyLimit ?? 10)
          .then((r) => ((r.data ?? []) as Message[]).reverse()),
    db
      .from("monthly_numbers")
      .select("*")
      .eq("enterprise_id", enterpriseId)
      .order("month", { ascending: false })
      .limit(12)
      .then((r) => (r.data ?? []) as MonthlyNumbers[]),
    libraryPassages(db, enterprise.org_id, vector, documentLimit === 0 ? 0 : 3),
    db
      .rpc("similar_outcomes", { p_enterprise_id: enterpriseId, p_k: 4 })
      .then((r) => (r.error ? [] : (r.data ?? [])) as SimilarOutcome[]),
    db
      .from("answer_feedback")
      .select("rating, comment")
      .eq("org_id", enterprise.org_id)
      .not("comment", "is", null)
      .order("created_at", { ascending: false })
      .limit(MAX_FEEDBACK)
      .then((r) => (r.data ?? []) as { rating: number; comment: string }[]),
  ]);

  const basics = [
    `Name: ${enterprise.name}`,
    enterprise.contact_person && `Entrepreneur / contact: ${enterprise.contact_person}`,
    enterprise.location && `Location: ${enterprise.location}`,
    enterprise.sector && `Sector: ${enterprise.sector}`,
  ]
    .filter(Boolean)
    .join("\n");

  const factText = facts.length
    ? facts.map((f) => `- [fact ${f.id}] (${f.section}) ${f.statement}`).join("\n")
    : "(none yet)";
  const problemText = problems.length
    ? problems
        .map((p) => `- [problem ${p.id}] ${p.title} – status ${p.status}, severity ${p.severity}, priority ${p.priority}. ${p.description ?? ""}`)
        .join("\n")
    : "(none yet)";
  const documentText = documents.length
    ? documents.map((d) => `- "${d.name}"${d.doc_type ? ` (${d.doc_type})` : ""}: ${d.summary ?? ""}`).join("\n")
    : "(none uploaded)";
  const passageText = passages.length
    ? passages.map((p) => `[from "${p.document_name}"]\n${p.content.slice(0, MAX_PASSAGE_CHARS)}`).join("\n\n")
    : "";
  const libraryText = library.length
    ? library
        .map((p) => `[from the team library: "${p.document_name}"${p.category ? `, ${p.category}` : ""}]\n${p.content.slice(0, MAX_PASSAGE_CHARS)}`)
        .join("\n\n")
    : "";
  const similarText = similar.length
    ? similar
        .map(
          (o) =>
            `- ${o.enterprise_name}${o.sector ? ` (${o.sector}` : " ("}${o.location ? `, ${o.location}` : ""}): ${o.problem_title ? `${o.problem_title}. ` : ""}${o.what_happened} → ${o.result}${o.learnings ? `. Learning: ${o.learnings}` : ""}`,
        )
        .join("\n")
    : "";
  const feedbackText = feedback
    .filter((f) => f.comment?.trim())
    .map((f) => `- ${f.rating > 0 ? "Liked" : "Disliked"}: ${f.comment.trim().slice(0, 300)}`)
    .join("\n");
  const outcomeText = outcomes.length
    ? outcomes.map((o) => `- ${o.what_happened} → ${o.result}${o.learnings ? `. Learning: ${o.learnings}` : ""}`).join("\n")
    : "(none yet)";

  let text = `ENTERPRISE CONTEXT
${basics}

REGISTRATIONS AND FINANCE STATUS
${registrationsToText(enterprise.registrations)}

PROFILE
${profileToText(profile)}

MONTHLY NUMBERS (newest first)
${numbersToText(numbers)}

RELEVANT FACTS
${factText}

UPLOADED DOCUMENTS
${documentText}
${passageText ? `\nRELEVANT PASSAGES FROM DOCUMENTS\n${passageText}\n` : ""}${
    libraryText ? `\nFROM OUR TEAM LIBRARY (schemes, playbooks, trusted suppliers and buyers)\n${libraryText}\n` : ""
  }
OPEN PROBLEMS
${problemText}

PAST OUTCOMES AND LEARNINGS
${outcomeText}${similarText ? `\n\nWHAT HAPPENED WITH SIMILAR ENTERPRISES WE SUPPORT\n${similarText}` : ""}${
    feedbackText ? `\n\nTEAM FEEDBACK ON EARLIER AI ANSWERS (follow it)\n${feedbackText}` : ""
  }`;
  if (text.length > MAX_CONTEXT_CHARS) text = text.slice(0, MAX_CONTEXT_CHARS) + "\n…(truncated)";

  return {
    enterprise,
    profile,
    facts,
    problems,
    outcomes,
    history: history.map((m) => ({
      role: m.role,
      content: m.content.length > MAX_MESSAGE_CHARS ? m.content.slice(0, MAX_MESSAGE_CHARS) + "…" : m.content,
    })),
    text,
  };
}

type SimilarOutcome = {
  enterprise_name: string;
  sector: string | null;
  location: string | null;
  problem_title: string | null;
  what_happened: string;
  result: string;
  learnings: string | null;
};
type LibraryPassage = { document_name: string; category: string | null; content: string; similarity: number };

async function libraryPassages(db: SupabaseClient, orgId: string, vector: number[] | null, k: number) {
  if (!vector || k === 0) return [] as LibraryPassage[];
  const { data, error } = await db.rpc("match_library_chunks", {
    p_org_id: orgId,
    p_query_embedding: JSON.stringify(vector),
    p_k: k,
  });
  if (error) return [] as LibraryPassage[];
  return ((data ?? []) as LibraryPassage[]).filter((p) => p.similarity > 0.5);
}

/**
 * Good examples for an output type: outputs the team liked or corrected themselves,
 * from any enterprise in the organisation. Used as style and quality guides.
 */
export async function goodExamples(db: SupabaseClient, type: string): Promise<string> {
  const { data: liked } = await db.from("answer_feedback").select("output_id").eq("rating", 1).not("output_id", "is", null).limit(50);
  const likedIds = (liked ?? []).map((l) => l.output_id as string);
  let q = db.from("outputs").select("title, content").eq("type", type).order("created_at", { ascending: false }).limit(2);
  q = likedIds.length ? q.or(`edited.eq.true,id.in.(${likedIds.join(",")})`) : q.eq("edited", true);
  const { data, error } = await q;
  if (error || !data?.length) return "";
  return (data as Pick<Output, "title" | "content">[])
    .map((o) => `--- Example: ${o.title}\n${o.content.slice(0, MAX_EXAMPLE_CHARS)}`)
    .join("\n\n");
}

type DocSummary = { id: string; name: string; doc_type: string | null; summary: string | null };
type Passage = { document_name: string; content: string; similarity: number };

async function relevantPassages(db: SupabaseClient, enterpriseId: string, vector: number[] | null, k: number) {
  if (!vector || k === 0) return [] as Passage[];
  const { data, error } = await db.rpc("match_document_chunks", {
    p_enterprise_id: enterpriseId,
    p_query_embedding: JSON.stringify(vector),
    p_k: k,
  });
  if (error) return [] as Passage[]; // e.g. documents migration not run yet
  // Skip passages that are only loosely related to the question.
  return ((data ?? []) as Passage[]).filter((p) => p.similarity > 0.45);
}

async function relevantFacts(db: SupabaseClient, enterpriseId: string, vector: number[] | null, k: number) {
  if (vector) {
    const { data, error } = await db.rpc("match_facts", {
      p_enterprise_id: enterpriseId,
      p_query_embedding: JSON.stringify(vector),
      p_k: k,
    });
    if (!error && data && data.length) {
      // Always include a few of the newest facts too, so fresh information is never missed.
      const recent = await recentFacts(db, enterpriseId, 4);
      const seen = new Set<string>();
      return [...(data as Fact[]), ...recent].filter((f) => !seen.has(f.id) && seen.add(f.id));
    }
  }
  return recentFacts(db, enterpriseId, k + 4);
}

async function recentFacts(db: SupabaseClient, enterpriseId: string, k: number) {
  const { data } = await db
    .from("facts")
    .select("id, section, statement, value, unit")
    .eq("enterprise_id", enterpriseId)
    .order("created_at", { ascending: false })
    .limit(k);
  return (data ?? []) as Fact[];
}

export async function touchEnterprise(db: SupabaseClient, id: string) {
  await db.from("enterprises").update({ last_activity_at: new Date().toISOString() }).eq("id", id);
}
