"use client";

import { t } from "@/lib/strings";
import { ScanSearch } from "lucide-react";
import type { Problem, ProblemStatus } from "@/lib/types";
import { Badge, Button, Card } from "@/components/ui";
import type { WorkspaceData } from "./useWorkspace";
import type { Actions } from "./Workspace";

const STATUS_TONE: Record<ProblemStatus, "neutral" | "good" | "warn" | "bad" | "info"> = {
  suggested: "info",
  open: "warn",
  investigating: "warn",
  solving: "info",
  resolved: "good",
  dropped: "neutral",
};

const STATUSES: ProblemStatus[] = ["open", "investigating", "solving", "resolved", "dropped"];

export function ProblemsPanel({ ws, actions }: { ws: WorkspaceData; actions: Actions }) {
  const suggested = ws.problems.filter((p) => p.status === "suggested");
  const active = ws.problems.filter((p) => ["open", "investigating", "solving"].includes(p.status));
  const closed = ws.problems.filter((p) => ["resolved", "dropped"].includes(p.status));

  return (
    <div className="flex flex-col gap-4">
      <Button variant="secondary" onClick={() => actions.findProblems(false)} disabled={!!actions.working}>
        <ScanSearch size={16} /> {actions.working ?? t.findProblems}
      </Button>
      {ws.problems.length === 0 && (
        <p className="text-sm text-muted">
          No problems identified yet. Keep adding information in chat — the AI looks for problems every few messages, or tap
          “{t.findProblems}”.
        </p>
      )}
      <Group title="Suggested by AI" items={suggested} ws={ws} actions={actions} />
      <Group title="Active" items={active} ws={ws} actions={actions} />
      <Group title="Closed" items={closed} ws={ws} actions={actions} />
      {ws.outcomes.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Outcomes & learnings</h3>
          <div className="flex flex-col gap-2">
            {ws.outcomes.map((o) => (
              <Card key={o.id} className="text-sm">
                <div className="mb-1 flex items-center gap-2">
                  <Badge tone={o.result === "worked" ? "good" : o.result === "failed" ? "bad" : "warn"}>{o.result}</Badge>
                  <span className="text-xs text-muted">{new Date(o.created_at).toLocaleDateString("en-IN")}</span>
                </div>
                <p>{o.what_happened}</p>
                {o.learnings && <p className="mt-1 text-muted">Learning: {o.learnings}</p>}
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Group({ title, items, ws, actions }: { title: string; items: Problem[]; ws: WorkspaceData; actions: Actions }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{title}</h3>
      <div className="flex flex-col gap-2">
        {items.map((p) => (
          <ProblemCard key={p.id} problem={p} ws={ws} actions={actions} />
        ))}
      </div>
    </div>
  );
}

export function ProblemCard({ problem: p, ws, actions, compact }: { problem: Problem; ws: WorkspaceData; actions: Actions; compact?: boolean }) {
  const evidence = ws.facts.filter((f) => p.evidence_fact_ids.includes(f.id));
  const solutions = ws.solutions.filter((s) => s.problem_id === p.id);
  const busy = !!actions.working;

  return (
    <Card className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-auto font-medium">{p.title}</span>
        <Badge tone={STATUS_TONE[p.status]}>{p.status}</Badge>
        <Badge tone={p.severity >= 4 ? "bad" : "neutral"}>severity {p.severity}</Badge>
        <Badge>priority {p.priority}</Badge>
      </div>
      {p.description && <p className="text-fg-2">{p.description}</p>}
      {evidence.length > 0 && (
        <ul className="text-xs text-muted">
          {evidence.map((f) => (
            <li key={f.id}>
              Evidence: {f.statement}{" "}
              {f.source_message_id && (
                <button type="button" className="underline" onClick={() => actions.gotoMessage(f.source_message_id!)}>
                  source
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {p.status === "suggested" ? (
        <div className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => actions.setProblemStatus(p.id, "open")}>
            {t.accept}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => actions.setProblemStatus(p.id, "dropped")}>
            Dismiss
          </Button>
        </div>
      ) : (
        !compact && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => actions.researchSolutions(p.id)}>
              {solutions.length ? "Research more" : t.researchSolutions}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => actions.openOutcome(p.id, null)}>
              {t.recordOutcome}
            </Button>
            <select
              aria-label="Problem status"
              className="rounded-lg border border-line bg-surface px-2 py-1 text-xs"
              value={p.status}
              disabled={busy}
              onChange={(e) => actions.setProblemStatus(p.id, e.target.value as ProblemStatus)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        )
      )}
      {!compact && solutions.length > 0 && <SolutionList problem={p} ws={ws} actions={actions} />}
    </Card>
  );
}

/** Solution options for a problem, compared side by side (stacked on phones). */
export function SolutionList({ problem, ws, actions }: { problem: Problem; ws: WorkspaceData; actions: Actions }) {
  const solutions = ws.solutions.filter((s) => s.problem_id === problem.id && s.status !== "rejected");
  if (!solutions.length) return null;
  const busy = !!actions.working;
  return (
    <div className="flex snap-x gap-2 overflow-x-auto pb-1">
      {solutions.map((s) => (
        <div
          key={s.id}
          className={`flex w-[85%] shrink-0 snap-start flex-col gap-1.5 rounded-xl border p-3 text-sm sm:w-72 ${
            s.status === "chosen" ? "border-accent bg-accent/5" : "border-line bg-surface"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="font-medium">{s.title}</span>
            {s.status === "chosen" && <Badge tone="info">{t.chosen}</Badge>}
          </div>
          {s.description && <p className="text-fg-2">{s.description}</p>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs">
            <dt className="text-muted">Cost</dt>
            <dd>{s.est_cost || "—"}</dd>
            <dt className="text-muted">Effort</dt>
            <dd>{s.effort || "—"}</dd>
            <dt className="text-muted">Impact</dt>
            <dd>{s.impact || "—"}</dd>
          </dl>
          {s.pros && <p className="text-xs"><span className="text-emerald-600 dark:text-emerald-400">+ </span>{s.pros}</p>}
          {s.cons && <p className="text-xs"><span className="text-red-600 dark:text-red-400">− </span>{s.cons}</p>}
          {s.sources?.length > 0 && (
            <ul className="text-xs">
              {s.sources.map((src) => (
                <li key={src.url} className="truncate">
                  <a href={src.url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
                    {src.title || src.url}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-auto flex flex-wrap gap-2 pt-1">
            {s.status !== "chosen" ? (
              <Button size="sm" disabled={busy} onClick={() => actions.chooseSolution(s.id, problem.id)}>
                {t.choose}
              </Button>
            ) : (
              <>
                <Button size="sm" disabled={busy} onClick={() => actions.openCreateOutput(s.id)}>
                  {t.makeOutput}
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => actions.openOutcome(problem.id, s.id)}>
                  {t.recordOutcome}
                </Button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
