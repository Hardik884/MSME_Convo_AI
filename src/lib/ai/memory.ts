import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeProfile, profileToText, type Profile } from "@/lib/profile";
import type { Enterprise, Fact, Message, Outcome, Problem } from "@/lib/types";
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
const MAX_CONTEXT_CHARS = 22000; // roughly 6k tokens

export async function loadEnterprise(db: SupabaseClient, id: string): Promise<Enterprise> {
  const { data, error } = await db.from("enterprises").select("*").eq("id", id).single();
  if (error || !data) throw new HttpError(404, "Enterprise not found.");
  return data as Enterprise;
}

/**
 * Builds the memory the AI sees for one enterprise: basics, full profile, the most
 * relevant facts for the current message, open problems, past outcomes and recent chat.
 */
export async function buildContext(
  db: SupabaseClient,
  enterpriseId: string,
  query: string,
  opts: { historyLimit?: number; factLimit?: number } = {},
): Promise<EnterpriseContext> {
  const enterprise = await loadEnterprise(db, enterpriseId);
  const profile = normalizeProfile(enterprise.profile);
  const factLimit = opts.factLimit ?? 8;

  const [facts, problems, outcomes, history] = await Promise.all([
    relevantFacts(db, enterpriseId, query, factLimit),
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
  const outcomeText = outcomes.length
    ? outcomes.map((o) => `- ${o.what_happened} → ${o.result}${o.learnings ? `. Learning: ${o.learnings}` : ""}`).join("\n")
    : "(none yet)";

  let text = `ENTERPRISE CONTEXT
${basics}

PROFILE
${profileToText(profile)}

RELEVANT FACTS
${factText}

OPEN PROBLEMS
${problemText}

PAST OUTCOMES AND LEARNINGS
${outcomeText}`;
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

async function relevantFacts(db: SupabaseClient, enterpriseId: string, query: string, k: number) {
  const vectors = query.trim() ? await embed([query], "RETRIEVAL_QUERY") : null;
  if (vectors?.[0]) {
    const { data, error } = await db.rpc("match_facts", {
      p_enterprise_id: enterpriseId,
      p_query_embedding: JSON.stringify(vectors[0]),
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
