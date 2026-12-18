"use client";

import { useState } from "react";
import { OUTPUT_TYPES, type OutputType } from "@/lib/ai/schemas";
import { t } from "@/lib/strings";
import type { Message, Output } from "@/lib/types";
import { Button, ErrorText, Label, Sheet, Spinner, Textarea } from "@/components/ui";
import { ENTERPRISES_CHANGED } from "@/components/EnterpriseSidebar";
import { postJSON, type WorkspaceData } from "./useWorkspace";

export function CreateOutputSheet({
  ws,
  solutionId,
  onClose,
  onCreated,
}: {
  ws: WorkspaceData;
  solutionId: string | null;
  onClose: () => void;
  onCreated: (output: Output, message: Message) => void;
}) {
  const [type, setType] = useState<OutputType>(solutionId ? "action_plan" : "message");
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const solution = ws.solutions.find((s) => s.id === solutionId);

  async function create() {
    setBusy(true);
    setError("");
    try {
      const r = await postJSON<{ output: Output; message: Message }>(`/api/enterprises/${ws.id}/outputs`, {
        type,
        solution_id: solutionId,
        instructions: instructions.trim() || undefined,
      });
      await ws.loadOutputs();
      window.dispatchEvent(new Event(ENTERPRISES_CHANGED));
      onClose();
      onCreated(r.output, r.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the output.");
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={t.makeOutput}>
      <div className="flex flex-col gap-3">
        {solution && <p className="text-sm text-muted">For the chosen solution: {solution.title}</p>}
        <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Output type">
          {(Object.keys(OUTPUT_TYPES) as OutputType[]).map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
              <input type="radio" name="otype" checked={type === k} onChange={() => setType(k)} />
              {OUTPUT_TYPES[k]}
            </label>
          ))}
        </div>
        <div>
          <Label htmlFor="instr">Anything specific? (optional)</Label>
          <Textarea
            id="instr"
            rows={3}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="e.g. Message to the soap base supplier in Nashik asking for a 50 kg bulk price"
          />
        </div>
        <ErrorText>{error}</ErrorText>
        <Button onClick={create} disabled={busy}>
          {busy ? (
            <>
              <Spinner /> Creating…
            </>
          ) : (
            t.makeOutput
          )}
        </Button>
      </div>
    </Sheet>
  );
}

export function OutcomeSheet({
  ws,
  problemId,
  solutionId,
  onClose,
  onSaved,
}: {
  ws: WorkspaceData;
  problemId: string | null;
  solutionId: string | null;
  onClose: () => void;
  onSaved: (messages: (Message | null)[]) => void;
}) {
  const [problem, setProblem] = useState(problemId ?? "");
  const [what, setWhat] = useState("");
  const [result, setResult] = useState<"worked" | "partly" | "failed" | "unknown">("worked");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const candidates = ws.problems.filter((p) => p.status !== "suggested" && p.status !== "dropped");

  async function save() {
    setBusy(true);
    setError("");
    try {
      const r = await postJSON<{ userMessage: Message | null; message: Message | null }>(`/api/enterprises/${ws.id}/outcomes`, {
        problem_id: problem || null,
        solution_id: solutionId,
        what_happened: what,
        result,
      });
      await Promise.all([ws.loadProblems(), ws.loadOutcomes(), ws.loadProposals(), ws.loadFacts()]);
      window.dispatchEvent(new Event(ENTERPRISES_CHANGED));
      onClose();
      onSaved([r.userMessage, r.message]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={t.recordOutcome}>
      <div className="flex flex-col gap-3">
        <div>
          <Label htmlFor="oproblem">Problem</Label>
          <select
            id="oproblem"
            className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm"
            value={problem}
            onChange={(e) => setProblem(e.target.value)}
          >
            <option value="">General / not linked</option>
            {candidates.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="what">What was done and what happened?</Label>
          <Textarea
            id="what"
            rows={4}
            value={what}
            onChange={(e) => setWhat(e.target.value)}
            placeholder="e.g. She switched to the Nashik supplier at ₹180/kg. Saving about ₹2,000 a month."
          />
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Result">
          {(["worked", "partly", "failed", "unknown"] as const).map((r) => (
            <Button key={r} size="sm" variant={result === r ? "primary" : "secondary"} onClick={() => setResult(r)} aria-pressed={result === r}>
              {r === "partly" ? "partly worked" : r === "unknown" ? "too early to say" : r}
            </Button>
          ))}
        </div>
        <ErrorText>{error}</ErrorText>
        <Button onClick={save} disabled={busy || what.trim().length < 3}>
          {busy ? (
            <>
              <Spinner /> Saving…
            </>
          ) : (
            t.recordOutcome
          )}
        </Button>
      </div>
    </Sheet>
  );
}
