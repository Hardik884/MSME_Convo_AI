"use client";

import { useState } from "react";
import { Check, Copy, Download, FilePlus, Pencil, Share2 } from "lucide-react";
import { OUTPUT_TYPES } from "@/lib/ai/schemas";
import { t } from "@/lib/strings";
import type { Output } from "@/lib/types";
import { Markdown } from "@/components/Markdown";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Badge, Button, Card, ErrorText, Sheet, Textarea } from "@/components/ui";
import { FeedbackButtons } from "./FeedbackButtons";
import type { WorkspaceData } from "./useWorkspace";
import type { Actions } from "./Workspace";

export function typeLabel(type: string): string {
  if (type === "summary") return "Enterprise summary";
  return OUTPUT_TYPES[type as keyof typeof OUTPUT_TYPES] ?? type;
}

export function OutputsPanel({ ws, actions }: { ws: WorkspaceData; actions: Actions }) {
  return (
    <div className="flex flex-col gap-3">
      <Button variant="secondary" onClick={() => actions.openCreateOutput(null)} disabled={!!actions.working}>
        <FilePlus size={16} /> {t.makeOutput}
      </Button>
      {ws.outputs.length === 0 && (
        <p className="text-sm text-muted">
          Outputs are usable documents: supplier comparisons, WhatsApp messages, costing sheets, scheme checklists, action plans.
        </p>
      )}
      {ws.outputs.map((o) => (
        <button key={o.id} type="button" className="text-left" onClick={() => actions.openOutput(o.id)}>
          <Card className="flex flex-col gap-1 hover:bg-surface-2">
            <span className="font-medium">{o.title}</span>
            <div className="flex items-center gap-2">
              <Badge>{typeLabel(o.type)}</Badge>
              <span className="text-xs text-muted">{new Date(o.created_at).toLocaleDateString("en-IN")}</span>
            </div>
          </Card>
        </button>
      ))}
    </div>
  );
}

/** Shows an output with Copy, WhatsApp share, PDF (browser print), Edit and feedback buttons. */
export function OutputViewer({ ws, output, onClose }: { ws: WorkspaceData; output: Output | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  if (!output) return null;

  async function saveEdit() {
    setError("");
    const { error: upErr } = await supabaseBrowser()
      .from("outputs")
      .update({ content: draft, edited: true })
      .eq("id", output!.id);
    if (upErr) return setError(upErr.message);
    await ws.loadOutputs();
    setDraft(null);
  }

  async function copy() {
    await navigator.clipboard.writeText(output!.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  // WhatsApp links get very long; keep the text within a safe size.
  const waText = output.content.length > 3500 ? output.content.slice(0, 3500) + "…" : output.content;

  return (
    <Sheet
      open
      onClose={() => {
        setDraft(null);
        onClose();
      }}
      title={output.title}
    >
      {draft !== null ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted">{t.editedNote}</p>
          <Textarea rows={16} value={draft} onChange={(e) => setDraft(e.target.value)} className="font-mono text-sm" />
          <ErrorText>{error}</ErrorText>
          <div className="flex gap-2">
            <Button size="sm" onClick={saveEdit} disabled={!draft.trim()}>
              {t.save}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              {t.cancel}
            </Button>
          </div>
        </div>
      ) : (
      <>
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={copy}>
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t.copied : t.copy}
        </Button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-xs font-medium hover:bg-surface-2"
        >
          <Share2 size={14} /> {t.shareWhatsApp}
        </a>
        <Button size="sm" variant="secondary" onClick={() => window.print()}>
          <Download size={14} /> {t.downloadPdf}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setDraft(output.content)}>
          <Pencil size={14} /> {t.editOutput}
        </Button>
        <FeedbackButtons ws={ws} outputId={output.id} />
      </div>
      <div className="print-area text-base">
        <h1 className="mb-2 hidden text-xl font-semibold print:block">{output.title}</h1>
        <Markdown>{output.content}</Markdown>
      </div>
      </>
      )}
    </Sheet>
  );
}
