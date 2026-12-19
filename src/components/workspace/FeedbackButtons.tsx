"use client";

import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { t } from "@/lib/strings";
import { cn } from "@/components/ui";
import type { WorkspaceData } from "./useWorkspace";

/** Thumbs up / down on an AI answer or output. Notes on "not helpful" go into later briefings. */
export function FeedbackButtons({ ws, messageId, outputId }: { ws: WorkspaceData; messageId?: string; outputId?: string }) {
  const mine = ws.feedback.find((f) => (messageId ? f.message_id === messageId : f.output_id === outputId));
  const [busy, setBusy] = useState(false);

  async function rate(rating: 1 | -1) {
    const db = supabaseBrowser();
    setBusy(true);
    try {
      // Remove my earlier rating (RLS only lets me delete my own).
      const column = messageId ? "message_id" : "output_id";
      if (mine) await db.from("answer_feedback").delete().eq("id", mine.id);
      if (mine?.rating !== rating) {
        const comment = rating === -1 ? window.prompt(t.feedbackPrompt)?.trim() || null : null;
        await db.from("answer_feedback").insert({ enterprise_id: ws.id, [column]: messageId ?? outputId, rating, comment });
      }
      await ws.loadFeedback();
    } finally {
      setBusy(false);
    }
  }

  const btn = "rounded-md px-1.5 py-0.5 text-sm hover:bg-surface-2 disabled:opacity-50";
  return (
    <span className="no-print inline-flex items-center gap-0.5">
      <button
        type="button"
        className={cn(btn, mine?.rating === 1 ? "opacity-100" : "opacity-50")}
        aria-label={t.helpful}
        aria-pressed={mine?.rating === 1}
        title={t.helpful}
        disabled={busy}
        onClick={() => rate(1)}
      >
        👍
      </button>
      <button
        type="button"
        className={cn(btn, mine?.rating === -1 ? "opacity-100" : "opacity-50")}
        aria-label={t.notHelpful}
        aria-pressed={mine?.rating === -1}
        title={mine?.comment ?? t.notHelpful}
        disabled={busy}
        onClick={() => rate(-1)}
      >
        👎
      </button>
    </span>
  );
}
