"use client";

import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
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
      // One shared rating per answer: replace the earlier one.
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

  const btn = "inline-flex size-8 items-center justify-center rounded-full transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-50";
  return (
    <span className="no-print -ml-2 inline-flex items-center">
      <button
        type="button"
        className={cn(btn, mine?.rating === 1 ? "text-fg" : "text-muted")}
        aria-label={t.helpful}
        aria-pressed={mine?.rating === 1}
        title={t.helpful}
        disabled={busy}
        onClick={() => rate(1)}
      >
        <ThumbsUp size={15} fill={mine?.rating === 1 ? "currentColor" : "none"} />
      </button>
      <button
        type="button"
        className={cn(btn, mine?.rating === -1 ? "text-fg" : "text-muted")}
        aria-label={t.notHelpful}
        aria-pressed={mine?.rating === -1}
        title={mine?.comment ?? t.notHelpful}
        disabled={busy}
        onClick={() => rate(-1)}
      >
        <ThumbsDown size={15} fill={mine?.rating === -1 ? "currentColor" : "none"} />
      </button>
    </span>
  );
}
