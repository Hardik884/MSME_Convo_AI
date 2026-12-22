import { z } from "zod";
import { errorResponse, HttpError, requireMember } from "@/lib/supabase/server";
import { buildContext, goodExamples, touchEnterprise } from "@/lib/ai/memory";
import { generateJSON } from "@/lib/ai/provider";
import { outputSystem } from "@/lib/ai/prompts";
import { OUTPUT_TYPES, OutputSchema } from "@/lib/ai/schemas";
import { stripCitations } from "@/lib/ai/citations";
import { fillCalculations } from "@/lib/calc";

const Body = z.object({
  type: z.enum(Object.keys(OUTPUT_TYPES) as [keyof typeof OUTPUT_TYPES, ...(keyof typeof OUTPUT_TYPES)[]]),
  solution_id: z.string().uuid().nullable().optional(),
  instructions: z.string().max(2000).optional(),
});

// Capability 6: execution – produce a usable document and save it.
export async function POST(req: Request, ctx: RouteContext<"/api/enterprises/[id]/outputs">) {
  try {
    const { id } = await ctx.params;
    const db = await requireMember();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Choose what to create.");
    const { type, solution_id, instructions } = parsed.data;

    let solutionText = "";
    if (solution_id) {
      const { data: s } = await db.from("solutions").select("*, problems(title, description)").eq("id", solution_id).single();
      if (s) {
        const p = s.problems as { title: string; description: string | null } | null;
        solutionText = `\n\nCHOSEN SOLUTION\nFor problem: ${p?.title ?? ""}\n${s.title}: ${s.description ?? ""}\nCost: ${s.est_cost ?? ""}\nSources: ${JSON.stringify(s.sources)}`;
      }
    }

    const context = await buildContext(db, id, `${OUTPUT_TYPES[type]} ${instructions ?? ""} ${solutionText}`, {
      historyLimit: 6,
      factLimit: 15,
    });
    // Outputs the team liked or corrected before are the quality bar to match.
    const examples = await goodExamples(db, type);

    const out = await generateJSON(OutputSchema, {
      system: outputSystem(type),
      messages: [
        {
          role: "user",
          content: `${context.text}${solutionText}\n\nRECENT CONVERSATION\n${context.history
            .map((h) => `${h.role}: ${h.content}`)
            .join("\n")}\n\n${
            examples ? `GOOD EXAMPLES FROM OUR TEAM (match their quality and style; use this enterprise's own details)\n${examples}\n\n` : ""
          }${instructions ? `USER INSTRUCTIONS: ${instructions}\n\n` : ""}Return the JSON.`,
        },
      ],
      temperature: 0.4,
    });
    out.title = fillCalculations(stripCitations(out.title));
    out.content = fillCalculations(stripCitations(out.content));

    const { data: output, error } = await db
      .from("outputs")
      .insert({ enterprise_id: id, solution_id: solution_id ?? null, type, title: out.title, content: out.content })
      .select("*")
      .single();
    if (error) throw error;
    const { data: message } = await db
      .from("messages")
      .insert({
        enterprise_id: id,
        role: "assistant",
        content: `I've created **${out.title}**. Open it to copy, share on WhatsApp or download as PDF.`,
        metadata: { kind: "output", output_id: output.id },
      })
      .select("*")
      .single();
    await touchEnterprise(db, id);
    return Response.json({ output, message });
  } catch (err) {
    return errorResponse(err);
  }
}
