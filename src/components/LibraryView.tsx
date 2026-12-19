"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { FILE_ACCEPT } from "@/lib/file-types";
import { t } from "@/lib/strings";
import type { DocumentRow } from "@/lib/types";
import { Button, ErrorText, Label, Spinner } from "@/components/ui";
import { deleteDocument, DocumentCard, LinkSheet, openDocument, uploadToStorage } from "@/components/documents";
import { postJSON } from "@/components/workspace/useWorkspace";

/** The team library: documents shared by the whole organisation and used for every enterprise. */
export function LibraryView() {
  const db = supabaseBrowser();
  const [orgId, setOrgId] = useState<string | null>(null);
  const [docs, setDocs] = useState<DocumentRow[] | null>(null);
  const [category, setCategory] = useState("scheme");
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data: session } = await db.auth.getSession();
    const me = session.session?.user.id;
    const { data: member } = await db.from("members").select("org_id").eq("user_id", me ?? "").limit(1).maybeSingle();
    if (!member) return setDocs([]);
    setOrgId(member.org_id);
    const { data } = await db
      .from("documents")
      .select("*")
      .eq("org_id", member.org_id)
      .is("enterprise_id", null)
      .order("created_at", { ascending: false });
    setDocs((data ?? []) as DocumentRow[]);
  }, [db]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data on mount
    load();
  }, [load]);

  async function run(label: string, fn: () => Promise<unknown>) {
    setError("");
    setWorking(label);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setWorking(null);
      await load();
    }
  }

  const read = (label: string, body: object) => run(label, () => postJSON("/api/library", { ...body, category }));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-3 py-2.5 md:px-6">
        <Link href="/enterprises" className="rounded-lg px-2 py-1 text-lg md:hidden" aria-label={t.enterprises}>
          ←
        </Link>
        <h1 className="font-semibold">📚 {t.library}</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-3">
          <p className="text-sm text-muted">{t.libraryHelp}</p>
          <div>
            <Label htmlFor="lib-cat">{t.libraryCategory}</Label>
            <select
              id="lib-cat"
              className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {Object.entries(t.libraryCategories).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={!!working || !orgId}>
              + {t.uploadDocument}
            </Button>
            <Button variant="secondary" onClick={() => setLinkOpen(true)} disabled={!!working || !orgId}>
              🔗 {t.addLink}
            </Button>
          </div>
          {working && (
            <span className="inline-flex items-center gap-2 text-sm text-muted">
              <Spinner /> {working}
            </span>
          )}
          <ErrorText>{error}</ErrorText>
          {docs === null && <Spinner />}
          {docs?.length === 0 && <p className="text-sm text-muted">{t.noDocuments}</p>}
          {docs?.map((d) => (
            <DocumentCard
              key={d.id}
              doc={d}
              busy={!!working}
              onOpen={() => void openDocument(d).catch((err) => setError(err.message))}
              onRetry={() => run(t.readingDocument(d.name), () => postJSON("/api/library", { document_id: d.id }))}
              onDelete={() => {
                if (confirm(t.confirmDeleteDocument(d.name))) void run("Deleting…", () => deleteDocument(d));
              }}
            />
          ))}
        </div>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept={FILE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file && orgId) {
            void run(t.readingDocument(file.name), async () =>
              postJSON("/api/library", { ...(await uploadToStorage(orgId, file)), category }),
            );
          }
        }}
      />
      {linkOpen && (
        <LinkSheet
          onClose={() => setLinkOpen(false)}
          onSubmit={async (url, name) => {
            setLinkOpen(false);
            await read(t.readingDocument(name || url), { url, name: name || undefined });
          }}
        />
      )}
    </div>
  );
}
