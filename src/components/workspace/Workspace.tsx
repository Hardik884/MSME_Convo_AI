"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { overallCompleteness } from "@/lib/profile";
import { t } from "@/lib/strings";
import type { Message, Output, ProblemStatus } from "@/lib/types";
import { Button, cn, ErrorText, Progress } from "@/components/ui";
import { ENTERPRISES_CHANGED } from "@/components/EnterpriseSidebar";
import { postJSON, useWorkspace } from "./useWorkspace";
import { ChatPanel } from "./ChatPanel";
import { ProfilePanel } from "./ProfilePanel";
import { ProblemsPanel } from "./ProblemsPanel";
import { OutputsPanel, OutputViewer } from "./OutputsPanel";
import { ProposalReview } from "./ProposalReview";
import { CreateOutputSheet, OutcomeSheet } from "./ActionSheets";

type Tab = "chat" | "profile" | "problems" | "outputs";

export type Actions = {
  working: string | null;
  findProblems: (auto: boolean) => Promise<void>;
  openProposals: () => void;
  openCreateOutput: (solutionId: string | null) => void;
  openOutcome: (problemId: string | null, solutionId: string | null) => void;
  makeSummary: () => Promise<void>;
  openOutput: (id: string) => void;
  saveAsOutput: (content: string) => Promise<void>;
  researchSolutions: (problemId: string) => Promise<void>;
  chooseSolution: (solutionId: string, problemId: string) => Promise<void>;
  setProblemStatus: (problemId: string, status: ProblemStatus) => Promise<void>;
  gotoMessage: (messageId: string) => void;
};

export function Workspace() {
  const { id } = useParams<{ id: string }>();
  const ws = useWorkspace(id);
  const [tab, setTab] = useState<Tab>("chat");
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [proposalsOpen, setProposalsOpen] = useState(false);
  const [outputId, setOutputId] = useState<string | null>(null);
  const [createOutputFor, setCreateOutputFor] = useState<{ solutionId: string | null } | null>(null);
  const [outcomeFor, setOutcomeFor] = useState<{ problemId: string | null; solutionId: string | null } | null>(null);
  const db = supabaseBrowser();

  /** Runs a slow AI action with a status line and error handling. */
  async function run(label: string, fn: () => Promise<void>, quiet = false) {
    setError("");
    setWorking(label);
    try {
      await fn();
      window.dispatchEvent(new Event(ENTERPRISES_CHANGED));
    } catch (err) {
      if (!quiet) setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setWorking(null);
    }
  }

  const appendMessage = (m: Message | null | undefined) => {
    if (m) ws.setMessages((list) => [...list, m]);
  };

  const actions: Actions = {
    working,
    findProblems: (auto) =>
      run(
        "Looking for problems…",
        async () => {
          const r = await postJSON<{ message: Message }>(`/api/enterprises/${id}/problems`);
          await ws.loadProblems();
          appendMessage(r.message);
        },
        auto,
      ),
    openProposals: () => setProposalsOpen(true),
    openCreateOutput: (solutionId) => setCreateOutputFor({ solutionId }),
    openOutcome: (problemId, solutionId) => setOutcomeFor({ problemId, solutionId }),
    makeSummary: () =>
      run("Writing the enterprise summary…", async () => {
        const r = await postJSON<{ output: Output; message: Message }>(`/api/enterprises/${id}/summary`);
        await ws.loadOutputs();
        appendMessage(r.message);
        setOutputId(r.output.id);
      }),
    openOutput: (oid) => setOutputId(oid),
    saveAsOutput: (content) =>
      run("Saving…", async () => {
        const title = content.split("\n").find((l) => l.trim())?.replace(/^#+\s*/, "").slice(0, 80) ?? "Document";
        const { data, error } = await db
          .from("outputs")
          .insert({ enterprise_id: id, type: "custom", title, content })
          .select("id")
          .single();
        if (error) throw error;
        await ws.loadOutputs();
        setOutputId(data.id);
      }),
    researchSolutions: (problemId) =>
      run("Researching solutions…", async () => {
        const r = await postJSON<{ message: Message }>(`/api/enterprises/${id}/problems/${problemId}/solutions`);
        await ws.loadProblems();
        appendMessage(r.message);
        setTab("chat");
      }),
    chooseSolution: (solutionId, problemId) =>
      run("Saving…", async () => {
        await db.from("solutions").update({ status: "proposed" }).eq("problem_id", problemId).eq("status", "chosen");
        await db.from("solutions").update({ status: "chosen" }).eq("id", solutionId);
        await db.from("problems").update({ status: "solving" }).eq("id", problemId);
        await ws.loadProblems();
      }),
    setProblemStatus: (problemId, status) =>
      run("Saving…", async () => {
        const { error } = await db.from("problems").update({ status }).eq("id", problemId);
        if (error) throw error;
        await ws.loadProblems();
      }),
    gotoMessage: (messageId) => {
      setTab("chat");
      setTimeout(() => {
        const el = document.getElementById(`msg-${messageId}`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        el?.classList.add("ring-2", "ring-accent");
        setTimeout(() => el?.classList.remove("ring-2", "ring-accent"), 2000);
      }, 50);
    },
  };

  if (ws.notFound) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <p>This enterprise was not found, or you do not have access.</p>
        <Link href="/enterprises" className="text-accent underline">
          {t.enterprises}
        </Link>
      </div>
    );
  }

  const sideTab: Exclude<Tab, "chat"> = tab === "chat" ? "profile" : tab;
  const pct = overallCompleteness(ws.profile);
  const openProblems = ws.problems.filter((p) => ["suggested", "open", "investigating", "solving"].includes(p.status)).length;

  return (
    <div className="flex h-dvh min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-3 py-2.5 md:px-6">
        <Link href="/enterprises" className="rounded-lg px-2 py-1 text-lg md:hidden" aria-label={t.enterprises}>
          ←
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold">{ws.enterprise?.name ?? "…"}</h1>
          <p className="truncate text-xs text-muted">
            {t.workspace}
            {ws.enterprise?.location ? ` · ${ws.enterprise.location}` : ""} · {pct}% {t.profileComplete}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => actions.makeSummary()} disabled={!!working}>
          {t.summary}
        </Button>
      </header>

      <nav className="flex border-b border-line lg:hidden" aria-label="Workspace sections">
        {(["chat", "profile", "problems", "outputs"] as Tab[]).map((k) => (
          <TabButton key={k} active={tab === k} onClick={() => setTab(k)}>
            {tabLabel(k, ws.proposals.length, openProblems, ws.outputs.length)}
          </TabButton>
        ))}
      </nav>

      {error && (
        <div className="px-3 pt-2 md:px-6">
          <ErrorText>{error}</ErrorText>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <section className={cn("min-h-0 flex-1 flex-col", tab === "chat" ? "flex" : "hidden lg:flex")}>
          <ChatPanel ws={ws} actions={actions} />
        </section>
        <aside
          className={cn(
            "min-h-0 flex-col border-line lg:flex lg:w-[400px] lg:shrink-0 lg:border-l",
            tab === "chat" ? "hidden" : "flex w-full",
          )}
        >
          <nav className="hidden border-b border-line lg:flex" aria-label="Enterprise record">
            {(["profile", "problems", "outputs"] as const).map((k) => (
              <TabButton key={k} active={sideTab === k} onClick={() => setTab(k)}>
                {tabLabel(k, ws.proposals.length, openProblems, ws.outputs.length)}
              </TabButton>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-4">
            <div className="mb-3 flex items-center gap-2 lg:hidden">
              <Progress value={pct} />
              <span className="text-xs text-muted">{pct}%</span>
            </div>
            {sideTab === "profile" && <ProfilePanel ws={ws} actions={actions} />}
            {sideTab === "problems" && <ProblemsPanel ws={ws} actions={actions} />}
            {sideTab === "outputs" && <OutputsPanel ws={ws} actions={actions} />}
          </div>
        </aside>
      </div>

      <ProposalReview ws={ws} open={proposalsOpen} onClose={() => setProposalsOpen(false)} />
      <OutputViewer output={ws.outputs.find((o) => o.id === outputId) ?? null} onClose={() => setOutputId(null)} />
      {createOutputFor && (
        <CreateOutputSheet
          ws={ws}
          solutionId={createOutputFor.solutionId}
          onClose={() => setCreateOutputFor(null)}
          onCreated={(output, message) => {
            appendMessage(message);
            setOutputId(output.id);
          }}
        />
      )}
      {outcomeFor && (
        <OutcomeSheet
          ws={ws}
          problemId={outcomeFor.problemId}
          solutionId={outcomeFor.solutionId}
          onClose={() => setOutcomeFor(null)}
          onSaved={(msgs) => msgs.forEach(appendMessage)}
        />
      )}
    </div>
  );
}

function tabLabel(k: Tab, proposals: number, problems: number, outputs: number): string {
  if (k === "chat") return t.chat;
  if (k === "profile") return proposals ? `${t.profile} (${proposals})` : t.profile;
  if (k === "problems") return problems ? `${t.problems} (${problems})` : t.problems;
  return outputs ? `${t.outputs} (${outputs})` : t.outputs;
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex-1 border-b-2 px-2 py-2.5 text-sm font-medium",
        active ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}
