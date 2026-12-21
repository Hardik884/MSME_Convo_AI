"use client";

import { useState } from "react";
import { FileText, Link as LinkIcon } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fileKind, MAX_FILE_BYTES, safeFileName } from "@/lib/file-types";
import { t } from "@/lib/strings";
import type { DocumentRow } from "@/lib/types";
import { Badge, Button, Card, cn, ErrorText, Input, Label, Sheet, Spinner } from "@/components/ui";

// Shared by an enterprise's Files tab and the Team library.

/** Checks the file and uploads it to private storage under `folder`; returns the details to send to the API. */
export async function uploadToStorage(folder: string, file: File) {
  if (!fileKind(file.name, file.type)) throw new Error(t.fileUnsupported);
  if (file.size > MAX_FILE_BYTES) throw new Error(t.fileTooLarge);
  if (!navigator.onLine) throw new Error(t.offline);
  const path = `${folder}/${crypto.randomUUID()}/${safeFileName(file.name)}`;
  const { error } = await supabaseBrowser()
    .storage.from("documents")
    .upload(path, file, { contentType: file.type || undefined });
  if (error) throw new Error(error.message);
  return { path, name: file.name, mime_type: file.type || "application/octet-stream", size_bytes: file.size };
}

/** Opens the original file (short-lived private link) or the web page. */
export async function openDocument(doc: DocumentRow) {
  if (doc.source_url) {
    window.open(doc.source_url, "_blank", "noopener,noreferrer");
    return;
  }
  if (!doc.storage_path) return;
  const tab = window.open("", "_blank");
  const { data, error } = await supabaseBrowser().storage.from("documents").createSignedUrl(doc.storage_path, 300);
  if (error || !data) {
    tab?.close();
    throw new Error(error?.message ?? "Could not open the file.");
  }
  if (tab) tab.location.href = data.signedUrl;
  else window.location.href = data.signedUrl;
}

/** Deletes the stored file and the document (its passages, facts and pending proposals go with it). */
export async function deleteDocument(doc: DocumentRow) {
  const db = supabaseBrowser();
  if (doc.storage_path) await db.storage.from("documents").remove([doc.storage_path]);
  const { error } = await db.from("documents").delete().eq("id", doc.id);
  if (error) throw error;
}

function size(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return ` · ${Math.max(1, Math.round(bytes / 1024))} KB`;
  return ` · ${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function DocumentCard({
  doc,
  busy,
  onOpen,
  onRetry,
  onDelete,
}: {
  doc: DocumentRow;
  busy: boolean;
  onOpen: () => void;
  onRetry: () => void;
  onDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const label = doc.category ? (t.libraryCategories[doc.category] ?? doc.category) : doc.doc_type;
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 gap-2.5 font-medium">
          {doc.source_url ? <LinkIcon size={17} className="mt-0.5 shrink-0 text-muted" /> : <FileText size={17} className="mt-0.5 shrink-0 text-muted" />}
          <span className="min-w-0 break-words">{doc.name}</span>
        </span>
        {doc.status === "ready" && label && <Badge>{label}</Badge>}
        {doc.status === "processing" && <Badge tone="info">{t.documentReading}</Badge>}
        {doc.status === "failed" && <Badge tone="bad">{t.documentFailed}</Badge>}
      </div>
      <span className="text-xs text-muted">
        {new Date(doc.created_at).toLocaleDateString("en-IN")}
        {size(doc.size_bytes)}
      </span>
      {doc.summary && (
        <button type="button" className="text-left" onClick={() => setExpanded((e) => !e)}>
          <p className={cn("text-sm", !expanded && "line-clamp-3")}>{doc.summary}</p>
        </button>
      )}
      {doc.status === "failed" && doc.error && <p className="text-sm text-red-600 dark:text-red-400">{doc.error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={onOpen}>
          {t.openFile}
        </Button>
        {doc.status !== "ready" && (
          <Button size="sm" variant="secondary" onClick={onRetry} disabled={busy}>
            {t.tryAgain}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDelete} disabled={busy}>
          {t.delete}
        </Button>
      </div>
    </Card>
  );
}

/** Asks for a web link to read. */
export function LinkSheet({ onClose, onSubmit }: { onClose: () => void; onSubmit: (url: string, name: string) => Promise<void> }) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    const full = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    setBusy(true);
    setError("");
    try {
      await onSubmit(full, name.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read this page.");
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={t.addLink}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">{t.linkHelp}</p>
        <div>
          <Label htmlFor="link-url">{t.linkUrl}</Label>
          <Input id="link-url" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} autoFocus />
        </div>
        <div>
          <Label htmlFor="link-name">{t.linkName}</Label>
          <Input id="link-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <ErrorText>{error}</ErrorText>
        <Button onClick={submit} disabled={busy || url.trim().length < 4}>
          {busy ? (
            <>
              <Spinner /> {t.documentReading}
            </>
          ) : (
            t.readLink
          )}
        </Button>
      </div>
    </Sheet>
  );
}
