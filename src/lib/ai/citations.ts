import type { Source } from "@/lib/types";

// Chat replies cite the context as [S3]. These helpers are shared by the server and the chat screen.

const CITATION = /\[S(\d{1,3})\]/g;

/** Models sometimes group ids as [S2, S3] or [S2; 3]; this writes them as [S2][S3]. */
export function normalizeCitations(text: string): string {
  return text.replace(/\[(S\d{1,3}(?:\s*[,;]\s*S?\d{1,3})+)\]/g, (_, ids: string) =>
    ids
      .split(/\s*[,;]\s*/)
      .map((id) => `[S${id.replace(/^S/, "")}]`)
      .join(""),
  );
}

/** The sources a reply actually cites, in the order of their numbers. */
export function citedSources(reply: string, sources: Source[]): Source[] {
  const cited = new Set([...normalizeCitations(reply).matchAll(CITATION)].map((m) => `S${m[1]}`));
  return sources.filter((s) => cited.has(s.id));
}

/** Removes ids the model made up (no such source), so every number shown can be opened. */
export function dropUnknownCitations(reply: string, sources: Source[]): string {
  const known = new Set(sources.map((s) => s.id));
  return normalizeCitations(reply).replace(/ ?\[S(\d{1,3})\]/g, (match, n: string) => (known.has(`S${n}`) ? match : ""));
}

/** Removes source ids, e.g. from text that leaves the chat (documents, summaries). */
export function stripCitations(text: string): string {
  return normalizeCitations(text).replace(/ ?\[S\d{1,3}\]/g, "");
}

/** Turns [S3] into a link the chat's markdown shows as a small source number. */
export function linkCitations(text: string): string {
  return normalizeCitations(text).replace(CITATION, (_, n: string) => `[${n}](#source-S${n})`);
}
