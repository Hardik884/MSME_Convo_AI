"use client";

import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fieldLabel, isSection, normalizeProfile, SECTION_INFO, setField } from "@/lib/profile";
import { t } from "@/lib/strings";
import type { Proposal } from "@/lib/types";
import { Button, Card, ErrorText, Sheet, Textarea } from "@/components/ui";
import { ENTERPRISES_CHANGED } from "@/components/EnterpriseSidebar";
import type { WorkspaceData } from "./useWorkspace";

/** Review AI-proposed profile updates: accept, edit or reject each one. */
export function ProposalReview({ ws, open, onClose }: { ws: WorkspaceData; open: boolean; onClose: () => void }) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide(list: Proposal[], accept: boolean) {
    setBusy(true);
    setError("");
    try {
      const db = supabaseBrowser();
      if (accept) {
        const { data, error } = await db.from("enterprises").select("profile").eq("id", ws.id).single();
        if (error) throw error;
        let profile = normalizeProfile(data.profile);
        for (const p of list) {
          if (isSection(p.section)) profile = setField(profile, p.section, p.field, edits[p.id] ?? p.new_value);
        }
        const { error: upErr } = await db.from("enterprises").update({ profile }).eq("id", ws.id);
        if (upErr) throw upErr;
        ws.setProfile(profile);
      }
      for (const p of list) {
        await db
          .from("profile_proposals")
          .update({ status: accept ? "accepted" : "rejected", new_value: edits[p.id] ?? p.new_value })
          .eq("id", p.id);
      }
      await ws.loadProposals();
      window.dispatchEvent(new Event(ENTERPRISES_CHANGED));
      if (list.length === ws.proposals.length) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={t.proposalsPending(ws.proposals.length)}>
      <div className="flex flex-col gap-3">
        <ErrorText>{error}</ErrorText>
        {ws.proposals.length === 0 && <p className="text-sm text-muted">Nothing to review.</p>}
        {ws.proposals.map((p) => {
          const sectionTitle = isSection(p.section) ? SECTION_INFO[p.section].title : p.section;
          const label = isSection(p.section) ? fieldLabel(p.section, p.field) : p.field;
          return (
            <Card key={p.id} className="flex flex-col gap-2 text-sm">
              <p className="text-xs font-medium text-muted">
                {sectionTitle} · {label}
              </p>
              {p.old_value && <p className="text-muted line-through">{p.old_value}</p>}
              {editing === p.id ? (
                <Textarea
                  rows={3}
                  value={edits[p.id] ?? p.new_value}
                  onChange={(e) => setEdits((x) => ({ ...x, [p.id]: e.target.value }))}
                  autoFocus
                />
              ) : (
                <p className="whitespace-pre-wrap font-medium">{edits[p.id] ?? p.new_value}</p>
              )}
              {p.reason && <p className="text-xs text-muted">Why: {p.reason}</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busy} onClick={() => decide([p], true)}>
                  {t.accept}
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => setEditing(editing === p.id ? null : p.id)}>
                  {editing === p.id ? "Done editing" : t.edit}
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide([p], false)}>
                  {t.reject}
                </Button>
              </div>
            </Card>
          );
        })}
        {ws.proposals.length > 1 && (
          <Button disabled={busy} onClick={() => decide(ws.proposals, true)}>
            {t.acceptAll}
          </Button>
        )}
      </div>
    </Sheet>
  );
}
