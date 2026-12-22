import { after } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireMember } from "@/lib/supabase/server";
import { buildContext, touchEnterprise, updateChatSummary } from "@/lib/ai/memory";
import { citedSources, dropUnknownCitations } from "@/lib/ai/citations";
import { fillCalculations, fillStreamingCalculations } from "@/lib/calc";
import { extractAndSave, type ExtractionResult } from "@/lib/ai/extract";
import { needsExtraction } from "@/lib/ai/needs-extraction";
import { streamText } from "@/lib/ai/provider";
import { chatSystem } from "@/lib/ai/prompts";
import { splitSuggestions, visibleStreamText } from "@/lib/ai/parse";
import { weakestSections, SECTION_INFO } from "@/lib/profile";

const Body = z.object({ message: z.string().trim().min(1).max(8000) });

/**
 * One chat turn. Streams newline-delimited JSON events:
 *   {"type":"user","message":{...}}      the saved user message
 *   {"type":"text","text":"..."}         reply text so far (replace, not append)
 *   {"type":"done","message":{...}}          the saved reply (the screen stops waiting here)
 *   {"type":"extracted","extraction":{...}}  notes and profile updates saved from the message
 *   {"type":"error","error":"..."}
 */
export async function POST(req: Request, ctx: RouteContext<"/api/enterprises/[id]/chat">) {
  try {
    const { id } = await ctx.params;
    const db = await requireMember();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Message is empty or too long.");
    const text = parsed.data.message;

    const { data: userMsg, error } = await db
      .from("messages")
      .insert({ enterprise_id: id, role: "user", content: text })
      .select("*")
      .single();
    if (error || !userMsg) throw new HttpError(404, "Enterprise not found.");

    const context = await buildContext(db, id, text, { cite: true });
    const weak = weakestSections(context.profile, 2).map((k) => SECTION_INFO[k].title);

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        send({ type: "user", message: userMsg });

        // Capability 1+2 (and 7): extraction runs in parallel with the reply. Plain questions and
        // requests carry no new information, so they skip it (one AI request fewer).
        const extraction: Promise<ExtractionResult | { error: string }> = !needsExtraction(text)
          ? Promise.resolve({ factCount: 0, proposalCount: 0, outcomeRecorded: false })
          : extractAndSave(db, {
          enterpriseId: id,
          messageId: userMsg.id,
          text,
          profile: context.profile,
          contextText: context.text,
          problems: context.problems,
        }).catch((err) => {
          console.error("Extraction failed", err);
          return { error: err instanceof Error ? err.message : "Extraction failed" };
        });

        let full = "";
        try {
          for await (const chunk of streamText({
            system: chatSystem(weak),
            messages: [
              { role: "user", content: `${context.text}\n\n(End of context. The conversation follows.)` },
              { role: "assistant", content: "Understood. I have the enterprise context." },
              ...context.history,
            ],
          })) {
            full += chunk;
            send({ type: "text", text: dropUnknownCitations(fillStreamingCalculations(visibleStreamText(full)), context.sources) });
          }
          const split = splitSuggestions(full);
          const reply = dropUnknownCitations(fillCalculations(split.text), context.sources);
          const sources = citedSources(reply, context.sources);
          const { data: assistantMsg } = await db
            .from("messages")
            .insert({
              enterprise_id: id,
              role: "assistant",
              content: reply || "Noted.",
              metadata: { kind: "chat", suggestions: split.suggestions, ...(sources.length ? { sources } : {}) },
            })
            .select("*")
            .single();
          await touchEnterprise(db, id);
          send({ type: "done", message: assistantMsg });
          // Saving notes from the message finishes after the reply is shown.
          send({ type: "extracted", extraction: await extraction });
          // Keep the running summary of older messages up to date, after the reply is sent.
          after(() => updateChatSummary(db, id).catch((err) => console.error("Chat summary failed", err)));
        } catch (err) {
          await extraction;
          send({ type: "error", error: err instanceof Error ? err.message : "Something went wrong." });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
