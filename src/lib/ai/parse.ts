import { SuggestionsSchema } from "./schemas";
import type { Suggestion } from "@/lib/types";

/** Pulls the first JSON object/array out of a model reply (tolerates ```json fences). */
export function parseJSONLoose(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.search(/[[{]/);
    const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error("No JSON found in model reply");
  }
}

/** The chat reply ends with this marker followed by a JSON array of suggested actions. */
export const SUGGESTION_MARKER = "<<ACTIONS>>";

export function splitSuggestions(full: string): { text: string; suggestions: Suggestion[] } {
  const i = full.indexOf(SUGGESTION_MARKER);
  if (i < 0) return { text: full.trim(), suggestions: [] };
  const text = full.slice(0, i).trim();
  try {
    const parsed = SuggestionsSchema.safeParse(parseJSONLoose(full.slice(i + SUGGESTION_MARKER.length)));
    return { text, suggestions: parsed.success ? parsed.data.slice(0, 3) : [] };
  } catch {
    return { text, suggestions: [] };
  }
}

/**
 * While streaming, holds back text that might be the start of the marker so the
 * user never sees it. Returns the safe-to-show prefix of everything received so far.
 */
export function visibleStreamText(full: string): string {
  const i = full.indexOf(SUGGESTION_MARKER);
  if (i >= 0) return full.slice(0, i);
  for (let k = Math.min(SUGGESTION_MARKER.length - 1, full.length); k > 0; k--) {
    if (SUGGESTION_MARKER.startsWith(full.slice(-k))) return full.slice(0, -k);
  }
  return full;
}
