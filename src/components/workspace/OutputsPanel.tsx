"use client";

import { useState } from "react";
import { OUTPUT_TYPES } from "@/lib/ai/schemas";
import { t } from "@/lib/strings";
import type { Output } from "@/lib/types";
import { Markdown } from "@/components/Markdown";
import { Badge, Button, Card, Sheet } from "@/components/ui";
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
        + {t.makeOutput}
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

/** Shows an output with Copy, WhatsApp share and PDF (browser print) buttons. */
export function OutputViewer({ output, onClose }: { output: Output | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  if (!output) return null;

  async function copy() {
    await navigator.clipboard.writeText(output!.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  // WhatsApp links get very long; keep the text within a safe size.
  const waText = output.content.length > 3500 ? output.content.slice(0, 3500) + "…" : output.content;

  return (
    <Sheet open onClose={onClose} title={output.title}>
      <div className="no-print mb-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={copy}>
          {copied ? t.copied : t.copy}
        </Button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center rounded-xl border border-line px-3 py-1.5 text-xs font-medium hover:bg-surface-2"
        >
          {t.shareWhatsApp}
        </a>
        <Button size="sm" variant="secondary" onClick={() => window.print()}>
          {t.downloadPdf}
        </Button>
      </div>
      <div className="print-area text-[15px]">
        <h1 className="mb-2 hidden text-xl font-semibold print:block">{output.title}</h1>
        <Markdown>{output.content}</Markdown>
      </div>
    </Sheet>
  );
}
