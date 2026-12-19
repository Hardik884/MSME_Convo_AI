// File types the app accepts for upload. No dependencies, so the browser can use it too.

export const MAX_FILE_BYTES = 15 * 1024 * 1024; // matches the storage bucket limit
export const FILE_ACCEPT =
  ".pdf,.txt,.md,.csv,.tsv,.json,.docx,.xlsx,.pptx,.jpg,.jpeg,.png,.webp,.heic,.mp3,.wav,.ogg,.opus,.m4a,.aac,.flac,image/*,audio/*";

export type FileKind = "text" | "docx" | "xlsx" | "pptx" | "pdf" | "image" | "audio";

const EXT: Record<string, { kind: FileKind; mime?: string }> = {
  txt: { kind: "text" },
  md: { kind: "text" },
  csv: { kind: "text" },
  tsv: { kind: "text" },
  json: { kind: "text" },
  docx: { kind: "docx" },
  xlsx: { kind: "xlsx" },
  pptx: { kind: "pptx" },
  pdf: { kind: "pdf", mime: "application/pdf" },
  jpg: { kind: "image", mime: "image/jpeg" },
  jpeg: { kind: "image", mime: "image/jpeg" },
  png: { kind: "image", mime: "image/png" },
  webp: { kind: "image", mime: "image/webp" },
  heic: { kind: "image", mime: "image/heic" },
  heif: { kind: "image", mime: "image/heif" },
  mp3: { kind: "audio", mime: "audio/mp3" },
  wav: { kind: "audio", mime: "audio/wav" },
  ogg: { kind: "audio", mime: "audio/ogg" },
  opus: { kind: "audio", mime: "audio/ogg" }, // WhatsApp voice notes
  m4a: { kind: "audio", mime: "audio/aac" },
  aac: { kind: "audio", mime: "audio/aac" },
  flac: { kind: "audio", mime: "audio/flac" },
};

const ext = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

export function fileKind(name: string, mime: string): FileKind | null {
  const byExt = EXT[ext(name)];
  if (byExt) return byExt.kind;
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("text/")) return "text";
  return null;
}

/** The mime type to send to Gemini for PDFs, photos and audio. */
export function readableMime(name: string, mime: string): string {
  return EXT[ext(name)]?.mime ?? mime;
}

/** A storage-safe file name (keeps letters, digits, dot, dash, underscore). */
export function safeFileName(name: string): string {
  const cleaned = name.normalize("NFKD").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(-80);
  return cleaned.replace(/^[._]+/, "") || "file";
}
