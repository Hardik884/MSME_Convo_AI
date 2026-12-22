import { errorResponse, requireMember } from "@/lib/supabase/server";
import { buildContext, touchEnterprise } from "@/lib/ai/memory";
import { generateJSON } from "@/lib/ai/provider";
import { problemsSystem } from "@/lib/ai/prompts";
import { ProblemsSchema } from "@/lib/ai/schemas";

// Capability 4: problem identification. Proposed problems start as "suggested";
// the user accepts them into the list (status "open") or dismisses them.
export async function POST(_req: Request, ctx: RouteContext<"/api/enterprises/[id]/problems">) {
  try {
    const { id } = await ctx.params;
    const db = await requireMember();
    const context = await buildContext(db, id, "main business problems, costs, sales, constraints", {
      factIds: true,
      historyLimit: 0,
      factLimit: 25,
    });

    const result = await generateJSON(ProblemsSchema, {
      system: problemsSystem(),
      messages: [{ role: "user", content: `${context.text}\n\nIdentify the problems. Return the JSON.` }],
    });

    const factIds = new Set(context.facts.map((f) => f.id));
    let problems: unknown[] = [];
    if (result.problems.length) {
      const { data } = await db
        .from("problems")
        .insert(
          result.problems.map((p) => ({
            enterprise_id: id,
            title: p.title,
            description: p.description,
            evidence_fact_ids: p.evidence_fact_ids.filter((f) => factIds.has(f)),
            severity: p.severity,
            priority: p.priority,
            status: "suggested",
          })),
        )
        .select("*");
      problems = data ?? [];
    }

    const content = problems.length
      ? `I found ${problems.length} possible problem${problems.length === 1 ? "" : "s"}, with the evidence behind each. Accept the ones that are right, and I'll help research solutions.`
      : "I don't have enough information yet to identify problems with confidence. Tell me more about costs, sales and what the entrepreneur struggles with.";
    const { data: message } = await db
      .from("messages")
      .insert({
        enterprise_id: id,
        role: "assistant",
        content,
        metadata: { kind: "problems", problem_ids: (problems as { id: string }[]).map((p) => p.id) },
      })
      .select("*")
      .single();
    await touchEnterprise(db, id);
    return Response.json({ problems, message });
  } catch (err) {
    return errorResponse(err);
  }
}
