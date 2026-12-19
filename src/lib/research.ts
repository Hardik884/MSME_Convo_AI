import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type SearchResult = { title: string; url: string; content: string };

/**
 * Web research via Tavily (free tier: ~1,000 searches/month). Results are cached in the
 * database for 7 days per query to save quota. Without TAVILY_API_KEY it returns [] and
 * the AI works from its own knowledge (and says so).
 */
export async function webSearch(db: SupabaseClient, query: string): Promise<SearchResult[]> {
  const key = process.env.TAVILY_API_KEY;
  if (!key) return [];
  const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");

  const { data: cached } = await db.rpc("get_search_cache", { p_query: normalized });
  if (Array.isArray(cached)) return cached as SearchResult[];

  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ query, max_results: 5, search_depth: "basic", country: "india" }),
    });
    if (!res.ok) {
      console.error("Tavily error", res.status, await res.text().catch(() => ""));
      return [];
    }
    const data = (await res.json()) as { results?: { title?: string; url?: string; content?: string }[] };
    const results = (data.results ?? [])
      .filter((r) => r.url)
      .map((r) => ({ title: r.title ?? r.url!, url: r.url!, content: (r.content ?? "").slice(0, 700) }));
    await db.rpc("put_search_cache", { p_query: normalized, p_results: results });
    return results;
  } catch (err) {
    console.error("Search failed", err);
    return [];
  }
}

/** India-focused queries for a problem: market/supplier options and relevant schemes. */
export function researchQueries(problem: string, sector?: string | null, location?: string | null): string[] {
  const place = location ? ` ${location}` : "";
  const sec = sector ? ` ${sector}` : "";
  return [
    `${problem}${sec} small business solutions${place} India`,
    `${problem}${sec} suppliers OR prices${place} India`,
    `government scheme MSME${sec} ${problem} India`,
  ];
}

export function researchToText(results: SearchResult[]): string {
  if (!results.length) return "(No web results available – rely on general knowledge and say that prices/suppliers must be verified.)";
  return results.map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.content}`).join("\n\n");
}

/**
 * Reads a web page (business website, Google Maps listing, Instagram or online shop page)
 * with Tavily Extract. Some sites block reading; then this throws a clear message.
 */
export async function readWebPage(url: string): Promise<{ title: string; text: string }> {
  const key = process.env.TAVILY_API_KEY;
  if (!key) throw new Error("Reading web links needs TAVILY_API_KEY in .env.local.");
  const res = await fetch("https://api.tavily.com/extract", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ urls: [url], extract_depth: "advanced" }),
  });
  if (!res.ok) {
    console.error("Tavily extract error", res.status, await res.text().catch(() => ""));
    throw new Error("The web page could not be read right now. Please try again later.");
  }
  const data = (await res.json()) as { results?: { url?: string; raw_content?: string; title?: string }[] };
  const page = data.results?.[0];
  if (!page?.raw_content?.trim()) {
    throw new Error("This page could not be read. Some sites (often Instagram or Google Maps) block it; try the business's own website or paste the details in chat.");
  }
  return { title: page.title ?? url, text: page.raw_content };
}
