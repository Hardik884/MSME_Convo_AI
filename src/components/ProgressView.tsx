"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { normalizeProfile, overallCompleteness } from "@/lib/profile";
import { STAGES, stageOf } from "@/lib/progress";
import { t } from "@/lib/strings";
import { useReloadOnChange } from "@/lib/team-sync";
import type { ProblemStatus } from "@/lib/types";
import { timeAgo } from "@/components/EnterpriseSidebar";
import { useTeam } from "@/components/Team";
import { cn, ErrorText, Spinner } from "@/components/ui";

type Row = {
  id: string;
  name: string;
  sector: string | null;
  location: string | null;
  profile: unknown;
  last_activity_at: string;
  problems: { status: ProblemStatus }[];
  outputs: { id: string }[];
  outcomes: { id: string }[];
  profile_proposals: { id: string }[];
  messages: { created_by: string | null }[];
};

/** Every enterprise's progress on one page, live for the whole team. */
export function ProgressView() {
  const { me, members } = useTeam();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabaseBrowser()
      .from("enterprises")
      .select(
        "id, name, sector, location, profile, last_activity_at, problems(status), outputs(id), outcomes(id), profile_proposals(id), messages(created_by)",
      )
      .eq("profile_proposals.status", "pending")
      .eq("messages.role", "user")
      .order("created_at", { referencedTable: "messages", ascending: false })
      .limit(1, { referencedTable: "messages" })
      .order("last_activity_at", { ascending: false });
    if (error) return setError(error.message);
    setError("");
    setRows(data as Row[]);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data on mount
    load();
  }, [load]);
  useReloadOnChange(["enterprises", "messages", "problems", "outputs", "outcomes", "profile_proposals"], load);

  const who = (id: string | null | undefined) =>
    !id ? null : id === me ? t.you : (members.find((m) => m.user_id === id)?.name ?? t.teamMember);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-3 py-2.5 md:px-6">
        <Link
          href="/enterprises"
          className="-ml-1 inline-flex size-10 items-center justify-center rounded-full hover:bg-surface-2 md:hidden"
          aria-label={t.enterprises}
        >
          <ArrowLeft size={20} />
        </Link>
        <h1 className="py-1.5 text-[17px] font-semibold tracking-tight">{t.teamProgress}</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-3">
          <ErrorText>{error}</ErrorText>
          {!rows && !error && <Spinner />}
          {rows?.length === 0 && <p className="text-sm text-muted">{t.noEnterprises}</p>}
          {rows?.map((r) => {
            const stage = stageOf(r.problems, r.outcomes.length);
            const open = r.problems.filter((p) => ["open", "investigating", "solving"].includes(p.status)).length;
            const by = who(r.messages[0]?.created_by);
            return (
              <Link
                key={r.id}
                href={`/enterprises/${r.id}`}
                className="block rounded-2xl border border-line bg-surface p-4 transition-colors hover:bg-surface-2"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-medium">{r.name}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {by ? `${by}, ` : ""}
                    {timeAgo(r.last_activity_at)}
                  </span>
                </div>
                <p className="truncate text-[13px] text-muted">{[r.sector, r.location].filter(Boolean).join(" · ") || "—"}</p>
                <div className="mt-3 flex gap-1" aria-hidden>
                  {STAGES.map((s, i) => (
                    <span key={s} className={cn("h-1 flex-1 rounded-full", i <= stage ? "bg-accent" : "bg-white/12")} />
                  ))}
                </div>
                <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                  <span className="font-medium">{STAGES[stage]}</span>
                  <span className="text-[13px] text-muted">
                    {t.progressCounts(overallCompleteness(normalizeProfile(r.profile)), open, r.outputs.length, r.outcomes.length)}
                  </span>
                </div>
                {r.profile_proposals.length > 0 && (
                  <p className="mt-1 text-[13px] text-accent">{t.proposalsPending(r.profile_proposals.length)}</p>
                )}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
