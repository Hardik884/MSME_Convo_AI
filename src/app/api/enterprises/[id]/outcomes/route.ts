import { z } from "zod";
import { errorResponse, HttpError, requireUser } from "@/lib/supabase/server";
import { buildContext, touchEnterprise } from "@/lib/ai/memory";
import { extractAndSave, recordOutcome } from "@/lib/ai/extract";
import { generateText } from "@/lib/ai/provider";
import { PERSONA } from "@/lib/ai/prompts";

const Body = z.object({
  problem_id: z.string().uuid().nullable().optional(),
  solution_id: z.string().uuid().nullable().optional(),
  what_happened: z.string().trim().min(3).max(4000),
  result: z.enum(["worked", "partly", "failed", "unknown"]),
});

// Capability 7: outcome and learning, recorded from the "Record outcome" form.
export async function POST(req: Request, ctx: RouteContext<"/api/enterprises/[id]/outcomes">) {
  try {
    const { id } = await ctx.params;
    const { db } = await requireUser();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Describe what happened.");
    const o = parsed.data;

    let problemTitle = "";
    if (o.problem_id) {
      const { data } = await db.from("problems").select("title").eq("id", o.problem_id).single();
      problemTitle = data?.title ?? "";
    }

    // Save the report as a chat message so it is part of the enterprise history.
    const report = `Outcome${problemTitle ? ` for "${problemTitle}"` : ""} (${o.result}): ${o.what_happened}`;
    const { data: userMsg } = await db
      .from("messages")
      .insert({ enterprise_id: id, role: "user", content: report, metadata: { kind: "outcome" } })
      .select("*")
      .single();

    const context = await buildContext(db, id, report, { historyLimit: 0 });
    const learnings = (
      await generateText({
        system: `${PERSONA}\n\nIn 1-2 sentences, state the learning from this outcome that should guide future advice for this enterprise. Plain text only.`,
        messages: [{ role: "user", content: `${context.text}\n\nOUTCOME\n${report}` }],
      })
    ).trim();

    await recordOutcome(db, {
      enterpriseId: id,
      problemId: o.problem_id ?? null,
      solutionId: o.solution_id ?? null,
      what_happened: o.what_happened,
      result: o.result,
      learnings: learnings || null,
    });

    // The report may also contain new facts (e.g. new costs) → profile proposals.
    if (userMsg) {
      await extractAndSave(db, {
        enterpriseId: id,
        messageId: userMsg.id,
        text: report,
        profile: context.profile,
        contextText: context.text,
        problems: context.problems,
        allowOutcome: false,
      }).catch((err) => console.error("Extraction after outcome failed", err));
    }

    const { data: message } = await db
      .from("messages")
      .insert({
        enterprise_id: id,
        role: "assistant",
        content: `Outcome recorded.${learnings ? `\n\n**Learning:** ${learnings}` : ""}`,
        metadata: { kind: "outcome" },
      })
      .select("*")
      .single();
    await touchEnterprise(db, id);
    return Response.json({ userMessage: userMsg, message });
  } catch (err) {
    return errorResponse(err);
  }
}
