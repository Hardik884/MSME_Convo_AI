import { errorResponse, requireMember } from "@/lib/supabase/server";
import { buildContext, touchEnterprise } from "@/lib/ai/memory";
import { generateText } from "@/lib/ai/provider";
import { summarySystem } from "@/lib/ai/prompts";
import { fillCalculations } from "@/lib/calc";

// One-page enterprise summary: profile + problems + actions + outcomes.
export async function POST(_req: Request, ctx: RouteContext<"/api/enterprises/[id]/summary">) {
  try {
    const { id } = await ctx.params;
    const db = await requireMember();
    const context = await buildContext(db, id, "overall summary", { historyLimit: 0, factLimit: 20 });

    const [{ data: outputs }, { data: chosen }] = await Promise.all([
      db.from("outputs").select("title, type, created_at").eq("enterprise_id", id).order("created_at", { ascending: false }).limit(10),
      db
        .from("solutions")
        .select("title, status, problems!inner(enterprise_id, title)")
        .eq("problems.enterprise_id", id)
        .eq("status", "chosen"),
    ]);

    const extra = `\n\nCHOSEN SOLUTIONS\n${(chosen ?? []).map((s) => `- ${s.title}`).join("\n") || "(none)"}\n\nOUTPUTS CREATED\n${
      (outputs ?? []).map((o) => `- ${o.title} (${o.type})`).join("\n") || "(none)"
    }`;
    const content = fillCalculations(
      await generateText({
        system: summarySystem(),
        messages: [{ role: "user", content: `${context.text}${extra}\n\nWrite the summary.` }],
      }),
    ).trim();

    const title = `Enterprise summary – ${context.enterprise.name}`;
    const { data: output, error } = await db
      .from("outputs")
      .insert({ enterprise_id: id, type: "summary", title, content })
      .select("*")
      .single();
    if (error) throw error;
    const { data: message } = await db
      .from("messages")
      .insert({
        enterprise_id: id,
        role: "assistant",
        content: `I've prepared the **${title}**.`,
        metadata: { kind: "summary", output_id: output.id },
      })
      .select("*")
      .single();
    await touchEnterprise(db, id);
    return Response.json({ output, message });
  } catch (err) {
    return errorResponse(err);
  }
}
