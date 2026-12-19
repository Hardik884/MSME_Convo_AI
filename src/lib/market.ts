import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// Daily wholesale (mandi) prices from the Government of India's open data (Agmarknet),
// free with a data.gov.in API key. Prices are in ₹ per quintal (100 kg).

const RESOURCE = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070";

export type MandiPrice = {
  state: string;
  district: string;
  market: string;
  commodity: string;
  variety: string;
  arrival_date: string;
  min_price: number;
  max_price: number;
  modal_price: number;
};

/** Agmarknet names are in Title Case, e.g. "Onion", "Green Chilli". */
export const titleCase = (s: string) => s.trim().toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());

export async function mandiPrices(db: SupabaseClient, commodity: string, state?: string | null): Promise<{ prices: MandiPrice[]; wider: boolean }> {
  const key = process.env.DATA_GOV_API_KEY;
  if (!key) throw new Error("Market prices need DATA_GOV_API_KEY in .env.local (free from data.gov.in).");
  const c = titleCase(commodity);
  const s = state ? titleCase(state) : "";

  const cacheKey = `mandi:${c}:${s}`.toLowerCase();
  const { data: cached } = await db.rpc("get_search_cache", { p_query: cacheKey, p_max_age_days: 1 });
  if (cached && typeof cached === "object" && !Array.isArray(cached)) return cached as { prices: MandiPrice[]; wider: boolean };

  let prices = s ? await fetchPrices(key, c, s) : [];
  let wider = false;
  if (!prices.length) {
    // Nothing in that state today: show the commodity across India instead.
    prices = await fetchPrices(key, c, null);
    wider = !!s;
  }
  const result = { prices, wider };
  await db.rpc("put_search_cache", { p_query: cacheKey, p_results: result });
  return result;
}

async function fetchPrices(key: string, commodity: string, state: string | null): Promise<MandiPrice[]> {
  const url = new URL(RESOURCE);
  url.searchParams.set("api-key", key);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "30");
  url.searchParams.set("filters[commodity]", commodity);
  if (state) url.searchParams.set("filters[state.keyword]", state);
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) {
    console.error("data.gov.in error", res.status, await res.text().catch(() => ""));
    throw new Error("The market price service is not responding. Please try again later.");
  }
  const data = (await res.json()) as { records?: Record<string, string>[] };
  return (data.records ?? [])
    .map((r) => ({
      state: r.state ?? "",
      district: r.district ?? "",
      market: r.market ?? "",
      commodity: r.commodity ?? commodity,
      variety: r.variety ?? "",
      arrival_date: r.arrival_date ?? "",
      min_price: Number(r.min_price),
      max_price: Number(r.max_price),
      modal_price: Number(r.modal_price),
    }))
    .filter((r) => Number.isFinite(r.modal_price) && r.modal_price > 0)
    .sort((a, b) => a.modal_price - b.modal_price);
}

/** One plain sentence summarising the prices, to save as a fact. */
export function pricesToFact(commodity: string, prices: MandiPrice[]): string {
  const modal = prices.map((p) => p.modal_price).sort((a, b) => a - b);
  const median = modal[Math.floor(modal.length / 2)];
  const date = prices[0]?.arrival_date ?? "";
  const states = [...new Set(prices.map((p) => p.state))].slice(0, 3).join(", ");
  return `Mandi price of ${commodity} on ${date}: typical (modal) ₹${median.toLocaleString("en-IN")} per quintal, range ₹${modal[0].toLocaleString("en-IN")}–₹${modal.at(-1)!.toLocaleString("en-IN")} across ${prices.length} markets in ${states} (source: Agmarknet, data.gov.in).`;
}
