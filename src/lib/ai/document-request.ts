import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "@/lib/supabase/server";
import { fileKind, MAX_FILE_BYTES } from "@/lib/file-types";
import type { DocumentRow } from "@/lib/types";
import { ingestDocument, type IngestResult } from "./ingest";

export const LIBRARY_CATEGORIES = ["scheme", "playbook", "suppliers", "buyers", "other"] as const;

const Body = z.union([
  // A file the browser has just uploaded to Storage.
  z.object({
    path: z.string().min(1).max(300),
    name: z.string().min(1).max(200),
    mime_type: z.string().max(120).default("application/octet-stream"),
    size_bytes: z.number().int().min(0),
    category: z.enum(LIBRARY_CATEGORIES).optional(),
  }),
  // A web page: the business's website, Google Maps listing, Instagram or online shop.
  z.object({
    url: z.string().trim().url().max(1000),
    name: z.string().trim().max(200).optional(),
    category: z.enum(LIBRARY_CATEGORIES).optional(),
  }),
  // Read an earlier upload or link again.
  z.object({ document_id: z.string().uuid() }),
]);

export type DocumentScope = { enterpriseId: string } | { orgId: string };

/**
 * Creates (or re-reads) a document for an enterprise or the team library and ingests it.
 * On failure the document is kept with status "failed" so the user can try again.
 */
export async function handleDocumentRequest(
  db: SupabaseClient,
  rawBody: unknown,
  scope: DocumentScope,
): Promise<{ doc: DocumentRow; result: IngestResult }> {
  const parsed = Body.safeParse(rawBody);
  if (!parsed.success) throw new HttpError(400, "Upload details are missing or the link is not valid.");
  const body = parsed.data;
  const folder = "enterpriseId" in scope ? scope.enterpriseId : scope.orgId;
  const owner = "enterpriseId" in scope ? { enterprise_id: scope.enterpriseId } : { org_id: scope.orgId, enterprise_id: null };

  let doc: DocumentRow;
  if ("document_id" in body) {
    let q = db.from("documents").select("*").eq("id", body.document_id);
    q = "enterpriseId" in scope ? q.eq("enterprise_id", scope.enterpriseId) : q.eq("org_id", scope.orgId).is("enterprise_id", null);
    const { data } = await q.single();
    if (!data) throw new HttpError(404, "Document not found.");
    doc = data as DocumentRow;
    await db.from("documents").update({ status: "processing", error: null }).eq("id", doc.id);
  } else {
    let row: Record<string, unknown>;
    if ("url" in body) {
      const url = new URL(body.url);
      if (!/^https?:$/.test(url.protocol)) throw new HttpError(400, "Only web links (http or https) can be added.");
      row = { name: body.name || url.hostname + url.pathname.replace(/\/$/, ""), mime_type: "text/html", source_url: url.toString() };
    } else {
      if (!body.path.startsWith(`${folder}/`)) throw new HttpError(400, "File is not stored in the right place.");
      if (body.size_bytes > MAX_FILE_BYTES) throw new HttpError(413, "File is too large (max 15 MB).");
      if (!fileKind(body.name, body.mime_type)) {
        throw new HttpError(415, "This file type is not supported. Save it as PDF, Word (.docx) or Excel (.xlsx).");
      }
      row = { name: body.name, mime_type: body.mime_type, size_bytes: body.size_bytes, storage_path: body.path };
    }
    const { data, error } = await db
      .from("documents")
      .insert({ ...row, ...owner, category: "orgId" in scope ? (body.category ?? "other") : null })
      .select("*")
      .single();
    if (error || !data) {
      console.error("Document insert failed", error);
      throw new HttpError(403, "Could not save this document. Check you are signed in to the right organisation.");
    }
    doc = data as DocumentRow;
  }

  try {
    return { doc, result: await ingestDocument(db, doc) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not read this file.";
    await db.from("documents").update({ status: "failed", error: msg }).eq("id", doc.id);
    throw err;
  }
}
