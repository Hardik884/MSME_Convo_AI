import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chunkText, docxText, MAX_DOC_CHARS, pptxText, xlsxText } from "@/lib/doc-text";
import { fileKind, readableMime } from "@/lib/file-types";
import type { DocumentRow } from "@/lib/types";
import { HttpError } from "@/lib/supabase/server";
import { embed, generateJSON, readFile } from "./provider";
import { documentSystem, librarySystem, readFileInstruction } from "./prompts";
import { annotateAmounts } from "@/lib/indian-numbers";
import { DocumentReadSchema, LibraryReadSchema } from "./schemas";
import { readWebPage } from "@/lib/research";
import { saveFacts, saveProposals } from "./extract";
import { buildContext } from "./memory";

const MAX_CHUNKS = 60; // passages embedded per document (free-tier friendly)
const MAX_READ_CHARS = 30_000; // text the AI reads to summarise and extract facts

export type IngestResult = { factCount: number; proposalCount: number; summary: string; docType: string };

/**
 * Document ingestion: file or web page → text → searchable passages → summary, and for an
 * enterprise document also facts and profile proposals (which still wait for the user's review).
 * Team library documents (no enterprise) get a summary and passages only.
 */
export async function ingestDocument(db: SupabaseClient, doc: DocumentRow): Promise<IngestResult> {
  let text = (await documentText(db, doc)).trim();
  if (!text) throw new HttpError(422, "No readable content was found in this file.");
  if (text.length > MAX_DOC_CHARS) text = text.slice(0, MAX_DOC_CHARS) + "\n…(rest of the document not stored)";

  // Searchable passages, so later briefings can include the relevant part.
  const chunks = chunkText(text).slice(0, MAX_CHUNKS);
  const vectors = await embed(chunks.map((c) => `${doc.name}\n${c}`));
  await db.from("document_chunks").delete().eq("document_id", doc.id);
  await db.from("document_chunks").insert(
    chunks.map((content, idx) => ({
      document_id: doc.id,
      enterprise_id: doc.enterprise_id,
      idx,
      content,
      embedding: vectors?.[idx] ? JSON.stringify(vectors[idx]) : null,
    })),
  );

  if (!doc.enterprise_id) {
    const read = await generateJSON(LibraryReadSchema, {
      system: librarySystem(),
      messages: [{ role: "user", content: `DOCUMENT: ${doc.name}\n"""\n${text.slice(0, MAX_READ_CHARS)}\n"""\n\nReturn the JSON.` }],
    });
    await db
      .from("documents")
      .update({ status: "ready", doc_type: read.doc_type || null, summary: read.summary || null, content: text, chunk_count: chunks.length, error: null })
      .eq("id", doc.id);
    return { factCount: 0, proposalCount: 0, summary: read.summary, docType: read.doc_type };
  }
  const enterpriseId = doc.enterprise_id;

  // Summary, facts and profile proposals.
  const context = await buildContext(db, enterpriseId, text.slice(0, 2000), { historyLimit: 0, documentLimit: 0 });
  const read = await generateJSON(DocumentReadSchema, {
    system: documentSystem(),
    messages: [
      {
        role: "user",
        content: `${context.text}\n\nDOCUMENT: ${doc.name}\n"""\n${annotateAmounts(text.slice(0, MAX_READ_CHARS))}\n"""\n${
          text.length > MAX_READ_CHARS ? "(Only the first part of the document is shown.)\n" : ""
        }\nReturn the JSON.`,
      },
    ],
  });

  const source = { source_document_id: doc.id };
  await saveFacts(db, enterpriseId, read.facts.slice(0, 15), source);
  const proposalCount = await saveProposals(db, enterpriseId, read.proposals, context.profile, source);

  await db
    .from("documents")
    .update({
      status: "ready",
      doc_type: read.doc_type || null,
      summary: read.summary || null,
      content: text,
      chunk_count: chunks.length,
      error: null,
    })
    .eq("id", doc.id);

  return { factCount: Math.min(read.facts.length, 15), proposalCount, summary: read.summary, docType: read.doc_type };
}

async function documentText(db: SupabaseClient, doc: DocumentRow): Promise<string> {
  if (doc.source_url) {
    try {
      const page = await readWebPage(doc.source_url);
      return `Web page: ${page.title}\nURL: ${doc.source_url}\n\n${page.text}`;
    } catch (err) {
      throw new HttpError(422, err instanceof Error ? err.message : "The web page could not be read.");
    }
  }
  if (!doc.storage_path) throw new HttpError(404, "The uploaded file could not be found.");
  const { data: blob, error } = await db.storage.from("documents").download(doc.storage_path);
  if (error || !blob) throw new HttpError(404, "The uploaded file could not be found.");
  return fileToText(new Uint8Array(await blob.arrayBuffer()), doc.name, doc.mime_type);
}

async function fileToText(bytes: Uint8Array, name: string, mime: string): Promise<string> {
  const kind = fileKind(name, mime);
  try {
    switch (kind) {
      case "text":
        return new TextDecoder().decode(bytes);
      case "docx":
        return docxText(bytes);
      case "xlsx":
        return xlsxText(bytes);
      case "pptx":
        return pptxText(bytes);
      case "pdf":
      case "image":
      case "audio":
        return await readFile({ data: bytes, mimeType: readableMime(name, mime) }, readFileInstruction(kind));
      default:
        throw new HttpError(415, "This file type is not supported. Save it as PDF, Word (.docx) or Excel (.xlsx).");
    }
  } catch (err) {
    if (err instanceof HttpError || (err as { status?: number }).status) throw err;
    console.error("Could not read file", err);
    throw new HttpError(422, "This file could not be read. It may be damaged or password-protected.");
  }
}
