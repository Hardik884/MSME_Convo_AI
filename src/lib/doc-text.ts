import { strFromU8, unzipSync } from "fflate";

// Turning uploaded files into text. Office files are unzipped and read here; PDFs, photos
// and voice notes are read by Gemini (see readFile in src/lib/ai/provider.ts).
export const MAX_DOC_CHARS = 200_000; // text kept per document

// ---------------------------------------------------------------- Office files

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

function tidy(s: string): string {
  return s
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function unzip(data: Uint8Array, keep: (name: string) => boolean): Record<string, string> {
  const files = unzipSync(data, { filter: (f) => keep(f.name) });
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strFromU8(v)]));
}

/** Word (.docx): paragraphs as lines, table cells separated by " | ". */
export function docxText(data: Uint8Array): string {
  const xml = unzip(data, (n) => n === "word/document.xml")["word/document.xml"] ?? "";
  const text = xml
    .replace(/<w:(instrText|delText)[^>]*>[^<]*<\/w:\1>/g, "")
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<w:br[^>]*\/>/g, "\n")
    .replace(/<\/w:p>\s*<\/w:tc>/g, "</w:tc>")
    .replace(/<\/w:tc>/g, " | ")
    .replace(/<\/w:tr>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "");
  return tidy(decodeXml(text));
}

/** PowerPoint (.pptx): text of each slide, in order. */
export function pptxText(data: Uint8Array): string {
  const files = unzip(data, (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  const num = (n: string) => Number(n.match(/(\d+)\.xml$/)?.[1] ?? 0);
  return Object.keys(files)
    .sort((a, b) => num(a) - num(b))
    .map((name) => {
      const body = files[name].replace(/<\/a:p>/g, "\n").replace(/<[^>]+>/g, "");
      return `Slide ${num(name)}\n${tidy(decodeXml(body))}`;
    })
    .join("\n\n");
}

const MAX_SHEET_ROWS = 2000;

/** Excel (.xlsx): each sheet as rows of cells separated by " | ". */
export function xlsxText(data: Uint8Array): string {
  const files = unzip(
    data,
    (n) => n === "xl/sharedStrings.xml" || n === "xl/workbook.xml" || n === "xl/_rels/workbook.xml.rels" || /^xl\/worksheets\/[^/]+\.xml$/.test(n),
  );

  const shared = [...(files["xl/sharedStrings.xml"] ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    decodeXml([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("")),
  );

  const rels = new Map(
    [...(files["xl/_rels/workbook.xml.rels"] ?? "").matchAll(/<Relationship\b[^>]*>/g)].map((m) => [
      attr(m[0], "Id"),
      "xl/" + attr(m[0], "Target").replace(/^\/?xl\//, ""),
    ]),
  );
  const sheets = [...(files["xl/workbook.xml"] ?? "").matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    name: decodeXml(attr(m[0], "name")),
    path: rels.get(attr(m[0], "r:id")) ?? "",
  }));

  return sheets
    .filter((s) => files[s.path])
    .map((s) => `Sheet: ${s.name}\n${sheetRows(files[s.path], shared)}`)
    .join("\n\n")
    .trim();
}

function attr(tag: string, name: string): string {
  return tag.match(new RegExp(`\\b${name.replace(":", "\\:")}="([^"]*)"`))?.[1] ?? "";
}

function colIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? "A";
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}

function sheetRows(xml: string, shared: string[]): string {
  const lines: string[] = [];
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    if (lines.length >= MAX_SHEET_ROWS) {
      lines.push("…(more rows not shown)");
      break;
    }
    const cells: string[] = [];
    for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const inner = c[2] ?? "";
      const type = attrs.match(/\bt="([^"]*)"/)?.[1];
      const v = inner.match(/<v>([^<]*)<\/v>/)?.[1];
      let value = "";
      if (type === "s") value = shared[Number(v)] ?? "";
      else if (type === "inlineStr") value = [...inner.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("");
      else if (type === "b") value = v === "1" ? "TRUE" : "FALSE";
      else value = v ?? "";
      const ref = attrs.match(/\br="([A-Z]+)\d+"/)?.[1];
      const i = ref ? colIndex(ref) : cells.length;
      while (cells.length < i) cells.push("");
      cells[i] = decodeXml(value).replace(/\s+/g, " ").trim();
    }
    if (cells.some(Boolean)) lines.push(cells.join(" | "));
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------- Chunking

/** Splits text into overlapping passages, preferring line or word breaks. */
export function chunkText(text: string, size = 1200, overlap = 150): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + size);
    if (end < text.length) {
      const nl = text.lastIndexOf("\n", end);
      const sp = text.lastIndexOf(" ", end);
      if (nl > start + size / 2) end = nl;
      else if (sp > start + size / 2) end = sp;
    }
    const piece = text.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= text.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}
