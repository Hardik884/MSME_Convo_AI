"use client";

import { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fieldLabel, normalizeProfile, SECTION_INFO, SECTIONS, setField, type SectionKey } from "@/lib/profile";
import { t } from "@/lib/strings";
import { Button, Card, cn, ErrorText, Progress, Textarea } from "@/components/ui";
import type { WorkspaceData } from "./useWorkspace";
import type { Actions } from "./Workspace";
import { NumbersCard, RegistrationsCard } from "./RecordCards";

/** Saves one field, starting from the latest profile in the database. */
export async function saveProfileField(ws: WorkspaceData, section: SectionKey, field: string, value: string) {
  const db = supabaseBrowser();
  const { data, error } = await db.from("enterprises").select("profile").eq("id", ws.id).single();
  if (error) throw error;
  const next = setField(normalizeProfile(data.profile), section, field, value);
  const { error: upErr } = await db.from("enterprises").update({ profile: next }).eq("id", ws.id);
  if (upErr) throw upErr;
  ws.setProfile(next);
}

export function ProfilePanel({ ws, actions }: { ws: WorkspaceData; actions: Actions }) {
  const [open, setOpen] = useState<SectionKey | null>(null);

  return (
    <div className="flex flex-col gap-3">
      {ws.proposals.length > 0 && (
        <Card className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2.5 text-sm font-medium">
            <Sparkles size={16} className="shrink-0 text-accent" /> {t.proposalsPending(ws.proposals.length)}</span>
          <Button size="sm" onClick={actions.openProposals}>
            {t.review}
          </Button>
        </Card>
      )}
      {ws.enterprise && (
        <Card className="text-sm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-muted">{t.contactLabel}</dt>
            <dd>{ws.enterprise.contact_person || "—"}</dd>
            <dt className="text-muted">{t.locationLabel}</dt>
            <dd>{ws.enterprise.location || "—"}</dd>
            <dt className="text-muted">{t.sectorLabel}</dt>
            <dd>{ws.enterprise.sector || "—"}</dd>
          </dl>
        </Card>
      )}
      <RegistrationsCard ws={ws} />
      <NumbersCard ws={ws} />
      {SECTIONS.map((key) => (
        <SectionCard key={key} section={key} ws={ws} actions={actions} open={open === key} onToggle={() => setOpen(open === key ? null : key)} />
      ))}
    </div>
  );
}

function SectionCard({
  section,
  ws,
  actions,
  open,
  onToggle,
}: {
  section: SectionKey;
  ws: WorkspaceData;
  actions: Actions;
  open: boolean;
  onToggle: () => void;
}) {
  const info = SECTION_INFO[section];
  const data = ws.profile[section];
  const fields = [...Object.keys(info.fields), ...Object.keys(data.fields).filter((f) => !(f in info.fields))];
  const facts = ws.facts.filter((f) => f.section === section);

  return (
    <Card className="p-0!">
      <button type="button" onClick={onToggle} className="flex w-full flex-col gap-1.5 p-4 text-left" aria-expanded={open}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">{info.title}</span>
          <span className="flex items-center gap-2 text-xs text-muted">
            {data.completeness}%
            <ChevronDown size={17} className={cn("shrink-0 transition-transform", open && "rotate-180")} />
          </span>
        </div>
        <Progress value={data.completeness} />
        <span className="text-xs text-muted">{info.question}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-line p-4">
          {fields.map((f) => (
            <FieldRow key={f} ws={ws} section={section} field={f} value={data.fields[f]} />
          ))}
          {facts.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">{t.facts}</p>
              <ul className="flex flex-col gap-1 text-sm">
                {facts.map((f) => (
                  <li key={f.id} className="flex items-start justify-between gap-2">
                    <span>• {f.statement}</span>
                    {f.source_message_id && (
                      <button
                        type="button"
                        className="shrink-0 text-xs text-accent underline"
                        onClick={() => actions.gotoMessage(f.source_message_id!)}
                      >
                        source
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function FieldRow({ ws, section, field, value }: { ws: WorkspaceData; section: SectionKey; field: string; value?: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    try {
      await saveProfileField(ws, section, field, draft);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{fieldLabel(section, field)}</span>
        {!editing && (
          <button
            type="button"
            className="text-xs text-accent"
            onClick={() => {
              setDraft(value ?? "");
              setEditing(true);
            }}
          >
            {t.edit}
          </button>
        )}
      </div>
      {editing ? (
        <div className="mt-1 flex flex-col gap-2">
          <Textarea rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
          <ErrorText>{error}</ErrorText>
          <div className="flex gap-2">
            <Button size="sm" onClick={save} disabled={busy}>
              {t.save}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              {t.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <p className={value ? "whitespace-pre-wrap" : "italic text-muted"}>{value || t.unknown}</p>
      )}
    </div>
  );
}
