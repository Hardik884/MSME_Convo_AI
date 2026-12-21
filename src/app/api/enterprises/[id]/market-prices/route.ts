import { z } from "zod";
import { errorResponse, HttpError, requireMember } from "@/lib/supabase/server";
import { loadEnterprise } from "@/lib/ai/memory";
import { saveFacts } from "@/lib/ai/extract";
import { mandiPrices, pricesToFact, titleCase } from "@/lib/market";

const Body = z.object({
  commodity: z.string().trim().min(2).max(60),
  state: z.string().trim().max(60).optional(),
  save: z.boolean().optional(),
});

/** Today's mandi (wholesale) prices for a commodity; with save=true, adds a summary fact to the record. */
export async function POST(req: Request, ctx: RouteContext<"/api/enterprises/[id]/market-prices">) {
  try {
    const { id } = await ctx.params;
    const db = await requireMember();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "Enter a commodity, e.g. Onion or Turmeric.");
    await loadEnterprise(db, id); // checks access
    const { commodity, state, save } = parsed.data;

    const { prices, wider } = await mandiPrices(db, commodity, state);
    let fact: string | null = null;
    if (save && prices.length) {
      fact = pricesToFact(titleCase(commodity), prices);
      await saveFacts(db, id, [{ section: "economics", statement: fact, value: null, unit: "₹/quintal", confidence: 0.9 }], {});
    }
    return Response.json({ prices, wider, fact });
  } catch (err) {
    return errorResponse(err);
  }
}
