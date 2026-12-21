"use client";

import { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { margin, monthLabel, NUMBER_FIELDS, profit, type NumberField } from "@/lib/numbers";
import {
  normalizeRegistrations,
  REGISTRATION_ITEMS,
  REGISTRATION_STATUSES,
  STATUS_LABEL,
  type RegistrationKey,
  type RegistrationStatus,
} from "@/lib/registrations";
import { t } from "@/lib/strings";
import { Button, Card, cn, ErrorText, Input, Label, Sheet, Spinner, Textarea } from "@/components/ui";
import type { WorkspaceData } from "./useWorkspace";

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

function Collapsible({ title, summary, children }: { title: string; summary: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="p-0!">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full flex-col gap-1 p-4 text-left" aria-expanded={open}>
        <span className="flex items-center justify-between gap-2 font-medium">
          {title}
          <ChevronDown size={17} className={cn("shrink-0 text-muted transition-transform", open && "rotate-180")} />
        </span>
        <span className="text-xs text-muted">{summary}</span>
      </button>
      {open && <div className="flex flex-col gap-3 border-t border-line p-4">{children}</div>}
    </Card>
  );
}

// ---------------------------------------------------------------- Registrations

export function RegistrationsCard({ ws }: { ws: WorkspaceData }) {
  const regs = normalizeRegistrations(ws.enterprise?.registrations);
  const known = Object.values(regs).filter((r) => r && r.status !== "unknown").length;
  const [error, setError] = useState("");

  async function save(key: RegistrationKey, status: RegistrationStatus, note?: string) {
    setError("");
    const db = supabaseBrowser();
    // Start from the latest saved checklist so two people editing don't overwrite each other.
    const { data, error: readErr } = await db.from("enterprises").select("registrations").eq("id", ws.id).single();
    if (readErr) return setError(readErr.message);
    const next = { ...normalizeRegistrations(data.registrations), [key]: { status, ...(note ? { note } : {}) } };
    const { error: upErr } = await db.from("enterprises").update({ registrations: next }).eq("id", ws.id);
    if (upErr) return setError(upErr.message);
    await ws.loadEnterprise();
  }

  return (
    <Collapsible title={t.registrations} summary={`${known} of ${Object.keys(REGISTRATION_ITEMS).length} recorded`}>
      <p className="text-xs text-muted">{t.registrationsHelp}</p>
      {(Object.keys(REGISTRATION_ITEMS) as RegistrationKey[]).map((key) => (
        <RegistrationRow key={key} label={REGISTRATION_ITEMS[key]} value={regs[key]} onSave={(s, n) => save(key, s, n)} />
      ))}
      <ErrorText>{error}</ErrorText>
    </Collapsible>
  );
}

function RegistrationRow({
  label,
  value,
  onSave,
}: {
  label: string;
  value?: { status: RegistrationStatus; note?: string };
  onSave: (status: RegistrationStatus, note?: string) => Promise<void>;
}) {
  const [note, setNote] = useState(value?.note ?? "");
  const status = value?.status ?? "unknown";
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <span className="text-xs font-medium text-muted">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {REGISTRATION_STATUSES.map((s) => (
          <Button
            key={s}
            size="sm"
            variant={status === s ? "primary" : "secondary"}
            aria-pressed={status === s}
            onClick={() => void onSave(s, note.trim() || undefined)}
          >
            {STATUS_LABEL[s]}
          </Button>
        ))}
      </div>
      {status !== "unknown" && (
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note.trim() !== (value?.note ?? "") && void onSave(status, note.trim() || undefined)}
          placeholder={t.notePlaceholder}
          className="py-1.5 text-sm"
          aria-label={`${label} – ${t.notePlaceholder}`}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Monthly numbers

export function NumbersCard({ ws }: { ws: WorkspaceData }) {
  const [editing, setEditing] = useState<string | null>(null); // month being edited
  const latest = ws.numbers[0];
  const summary = latest
    ? `${ws.numbers.length} month${ws.numbers.length === 1 ? "" : "s"} · latest ${monthLabel(latest.month)}${
        latest.sales != null ? ` · sales ${inr(Number(latest.sales))}` : ""
      }`
    : t.noNumbers;

  return (
    <Collapsible title={t.monthlyNumbers} summary={summary}>
      <p className="text-xs text-muted">{t.monthlyHelp}</p>
      <Button variant="secondary" size="sm" className="self-start" onClick={() => setEditing(new Date().toISOString().slice(0, 7))}>
        <Plus size={14} /> {t.addMonth}
      </Button>
      {ws.numbers.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-1 pr-2">{t.month}</th>
                <th className="py-1 pr-2 text-right">{t.sales}</th>
                <th className="py-1 pr-2 text-right">{t.profit}</th>
                <th className="py-1 text-right">{t.margin}</th>
              </tr>
            </thead>
            <tbody>
              {ws.numbers.map((r) => {
                const p = profit(r);
                const m = margin(r);
                return (
                  <tr key={r.id} className="cursor-pointer border-t border-line hover:bg-surface-2" onClick={() => setEditing(r.month.slice(0, 7))}>
                    <td className="py-1.5 pr-2">{monthLabel(r.month)}</td>
                    <td className="py-1.5 pr-2 text-right">{r.sales != null ? inr(Number(r.sales)) : "—"}</td>
                    <td className="py-1.5 pr-2 text-right">{p != null ? inr(p) : "—"}</td>
                    <td className="py-1.5 text-right">{m != null ? `${m.toFixed(0)}%` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {editing && <MonthSheet ws={ws} month={editing} onClose={() => setEditing(null)} />}
    </Collapsible>
  );
}

function MonthSheet({ ws, month, onClose }: { ws: WorkspaceData; month: string; onClose: () => void }) {
  const [m, setM] = useState(month);
  const existing = ws.numbers.find((r) => r.month.startsWith(m));
  const [values, setValues] = useState<Record<NumberField, string>>(() => fromRow(existing));
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function fromRow(r?: (typeof ws.numbers)[number]) {
    return Object.fromEntries(
      (Object.keys(NUMBER_FIELDS) as NumberField[]).map((k) => [k, r?.[k] != null ? String(r[k]) : ""]),
    ) as Record<NumberField, string>;
  }

  async function save() {
    setBusy(true);
    setError("");
    const row: Record<string, unknown> = { enterprise_id: ws.id, month: `${m}-01`, notes: notes.trim() || null };
    for (const k of Object.keys(NUMBER_FIELDS) as NumberField[]) {
      const v = values[k].replace(/[,₹\s]/g, "");
      row[k] = v === "" ? null : Number(v);
      if (row[k] != null && !Number.isFinite(row[k])) {
        setBusy(false);
        return setError(`${NUMBER_FIELDS[k]}: enter a number.`);
      }
    }
    const { error: upErr } = await supabaseBrowser().from("monthly_numbers").upsert(row, { onConflict: "enterprise_id,month" });
    if (upErr) {
      setBusy(false);
      return setError(upErr.message);
    }
    await ws.loadNumbers();
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={t.monthlyNumbers}>
      <div className="flex flex-col gap-3">
        <div>
          <Label htmlFor="nm-month">{t.month}</Label>
          <Input
            id="nm-month"
            type="month"
            value={m}
            max={new Date().toISOString().slice(0, 7)}
            onChange={(e) => {
              setM(e.target.value);
              const r = ws.numbers.find((x) => x.month.startsWith(e.target.value));
              setValues(fromRow(r));
              setNotes(r?.notes ?? "");
            }}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {(Object.keys(NUMBER_FIELDS) as NumberField[]).map((k) => (
            <div key={k}>
              <Label htmlFor={`nm-${k}`}>{NUMBER_FIELDS[k]}</Label>
              <Input
                id={`nm-${k}`}
                inputMode="decimal"
                value={values[k]}
                onChange={(e) => setValues((v) => ({ ...v, [k]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <div>
          <Label htmlFor="nm-notes">{t.notePlaceholder}</Label>
          <Textarea id="nm-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Diwali orders, machine broke for a week" />
        </div>
        <ErrorText>{error}</ErrorText>
        <Button onClick={save} disabled={busy || !m}>
          {busy ? <Spinner /> : t.save}
        </Button>
      </div>
    </Sheet>
  );
}
