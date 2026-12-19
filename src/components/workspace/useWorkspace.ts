"use client";

import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { normalizeProfile, type Profile } from "@/lib/profile";
import type { DocumentRow, Enterprise, Fact, Feedback, MonthlyNumbers, Message, Outcome, Output, Problem, Proposal, Solution } from "@/lib/types";

export type WorkspaceData = ReturnType<typeof useWorkspace>;

/** Loads everything the workspace shows for one enterprise, with reload helpers. */
export function useWorkspace(id: string) {
  const [enterprise, setEnterprise] = useState<Enterprise | null>(null);
  const [profile, setProfile] = useState<Profile>(() => normalizeProfile({}));
  const [messages, setMessages] = useState<Message[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [facts, setFacts] = useState<Fact[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [solutions, setSolutions] = useState<Solution[]>([]);
  const [outputs, setOutputs] = useState<Output[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [numbers, setNumbers] = useState<MonthlyNumbers[]>([]);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const db = supabaseBrowser();

  const loadEnterprise = useCallback(async () => {
    const { data } = await db.from("enterprises").select("*").eq("id", id).maybeSingle();
    if (!data) return setNotFound(true);
    setEnterprise(data as Enterprise);
    setProfile(normalizeProfile(data.profile));
  }, [db, id]);

  const loadMessages = useCallback(async () => {
    const { data } = await db.from("messages").select("*").eq("enterprise_id", id).order("created_at");
    setMessages((data ?? []) as Message[]);
  }, [db, id]);

  const loadProposals = useCallback(async () => {
    const { data } = await db
      .from("profile_proposals")
      .select("*")
      .eq("enterprise_id", id)
      .eq("status", "pending")
      .order("created_at");
    setProposals((data ?? []) as Proposal[]);
  }, [db, id]);

  const loadFacts = useCallback(async () => {
    const { data } = await db
      .from("facts")
      .select("id, enterprise_id, section, statement, value, unit, source_message_id, confidence, created_at")
      .eq("enterprise_id", id)
      .order("created_at", { ascending: false });
    setFacts((data ?? []) as Fact[]);
  }, [db, id]);

  const loadProblems = useCallback(async () => {
    const { data } = await db
      .from("problems")
      .select("*, solutions(*)")
      .eq("enterprise_id", id)
      .order("priority", { ascending: false })
      .order("created_at", { ascending: false });
    const rows = (data ?? []) as (Problem & { solutions: Solution[] })[];
    setProblems(rows.map((r) => ({ ...r, solutions: undefined }) as Problem));
    setSolutions(rows.flatMap((r) => r.solutions ?? []));
  }, [db, id]);

  const loadOutputs = useCallback(async () => {
    const { data } = await db.from("outputs").select("*").eq("enterprise_id", id).order("created_at", { ascending: false });
    setOutputs((data ?? []) as Output[]);
  }, [db, id]);

  const loadOutcomes = useCallback(async () => {
    const { data } = await db.from("outcomes").select("*").eq("enterprise_id", id).order("created_at", { ascending: false });
    setOutcomes((data ?? []) as Outcome[]);
  }, [db, id]);

  const loadDocuments = useCallback(async () => {
    const { data } = await db
      .from("documents")
      .select("id, enterprise_id, name, mime_type, size_bytes, storage_path, status, doc_type, summary, error, chunk_count, created_at")
      .eq("enterprise_id", id)
      .order("created_at", { ascending: false });
    setDocuments((data ?? []) as DocumentRow[]);
  }, [db, id]);

  const loadNumbers = useCallback(async () => {
    const { data } = await db.from("monthly_numbers").select("*").eq("enterprise_id", id).order("month", { ascending: false });
    setNumbers((data ?? []) as MonthlyNumbers[]);
  }, [db, id]);

  /** The signed-in user's own thumbs up / down for this enterprise. */
  const loadFeedback = useCallback(async () => {
    const { data: session } = await db.auth.getSession();
    const me = session.session?.user.id;
    if (!me) return;
    const { data } = await db
      .from("answer_feedback")
      .select("id, message_id, output_id, rating, comment, created_by")
      .eq("enterprise_id", id)
      .eq("created_by", me);
    setFeedback((data ?? []) as Feedback[]);
  }, [db, id]);

  const reloadAll = useCallback(async () => {
    await Promise.all([
      loadEnterprise(),
      loadMessages(),
      loadProposals(),
      loadFacts(),
      loadProblems(),
      loadOutputs(),
      loadOutcomes(),
      loadDocuments(),
      loadNumbers(),
      loadFeedback(),
    ]);
    setLoading(false);
  }, [loadEnterprise, loadMessages, loadProposals, loadFacts, loadProblems, loadOutputs, loadOutcomes, loadDocuments, loadNumbers, loadFeedback]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data on mount
    reloadAll();
  }, [reloadAll]);

  return {
    id,
    enterprise,
    profile,
    setProfile,
    messages,
    setMessages,
    proposals,
    facts,
    problems,
    solutions,
    outputs,
    outcomes,
    documents,
    numbers,
    feedback,
    loading,
    notFound,
    loadEnterprise,
    loadMessages,
    loadProposals,
    loadFacts,
    loadProblems,
    loadOutputs,
    loadOutcomes,
    loadDocuments,
    loadNumbers,
    loadFeedback,
    reloadAll,
  };
}

/** POST JSON to an API route; throws with the server's error message. */
export async function postJSON<T>(url: string, body: unknown = {}): Promise<T> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new Error("You seem to be offline. Please try again when connected.");
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}
