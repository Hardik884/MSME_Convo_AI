import { errorResponse, HttpError, requireMember } from "@/lib/supabase/server";
import { buildContext, touchEnterprise } from "@/lib/ai/memory";
import { generateJSON } from "@/lib/ai/provider";
import { solutionsSystem } from "@/lib/ai/prompts";
import { SolutionsSchema } from "@/lib/ai/schemas";
import { researchQueries, researchToText, webSearch } from "@/lib/research";
import type { Problem } from "@/lib/types";
import { fillCalculations } from "@/lib/calc";

// Capability 5: solution development – web research + compared options.
export async function POST(_req: Request, ctx: RouteContext<"/api/enterprises/[id]/problems/[problemId]/solutions">) {
  try {
    const { id, problemId } = await ctx.params;
    const db = await requireMember();
    const { data: problemRow } = await db.from("problems").select("*").eq("id", problemId).eq("enterprise_id", id).single();
    if (!problemRow) throw new HttpError(404, "Problem not found.");
    const problem = problemRow as Problem;

    const context = await buildContext(db, id, `${problem.title}. ${problem.description ?? ""}`, {
      historyLimit: 0,
      factLimit: 15,
    });

    const queries = researchQueries(problem.title, context.enterprise.sector, context.enterprise.location);
    const resultLists = await Promise.all(queries.map((q) => webSearch(db, q)));
    const seen = new Set<string>();
    const results = resultLists.flat().filter((r) => !seen.has(r.url) && seen.add(r.url)).slice(0, 12);
    const urlTitles = new Map(results.map((r) => [r.url, r.title]));

    const out = await generateJSON(SolutionsSchema, {
      system: solutionsSystem(),
      messages: [
        {
          role: "user",
          content: `${context.text}\n\nPROBLEM\n${problem.title}\n${problem.description ?? ""}\n\nWEB RESEARCH\n${researchToText(results)}\n\nReturn the JSON.`,
        },
      ],
    });

    let solutions: unknown[] = [];
    if (out.solutions.length) {
      const { data } = await db
        .from("solutions")
        .insert(
          out.solutions.map((s) => ({
            problem_id: problemId,
            title: s.title,
            description: fillCalculations(s.description),
            pros: fillCalculations(s.pros),
            cons: fillCalculations(s.cons),
            est_cost: fillCalculations(s.est_cost),
            effort: s.effort,
            impact: s.impact,
            // Keep only URLs that really came from the research.
            sources: s.source_urls.filter((u) => urlTitles.has(u)).map((u) => ({ url: u, title: urlTitles.get(u) })),
          })),
        )
        .select("*");
      solutions = data ?? [];
    }
    if (problem.status === "open") await db.from("problems").update({ status: "investigating" }).eq("id", problemId);

    const { data: message } = await db
      .from("messages")
      .insert({
        enterprise_id: id,
        role: "assistant",
        content:
          (fillCalculations(out.summary) || `Here are ${solutions.length} options for "${problem.title}".`) +
          (results.length ? "" : "\n\n_Web research was not available, so verify prices and suppliers locally._"),
        metadata: { kind: "solutions", problem_id: problemId },
      })
      .select("*")
      .single();
    await touchEnterprise(db, id);
    return Response.json({ solutions, message });
  } catch (err) {
    return errorResponse(err);
  }
}
