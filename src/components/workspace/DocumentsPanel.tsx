"use client";

import { t } from "@/lib/strings";
import { Button } from "@/components/ui";
import { DocumentCard } from "@/components/documents";
import type { WorkspaceData } from "./useWorkspace";
import type { Actions } from "./Workspace";

export function DocumentsPanel({ ws, actions }: { ws: WorkspaceData; actions: Actions }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={actions.pickDocument} disabled={!!actions.working}>
          + {t.uploadDocument}
        </Button>
        <Button variant="secondary" onClick={actions.addLink} disabled={!!actions.working}>
          🔗 {t.addLink}
        </Button>
      </div>
      <p className="text-sm text-muted">{t.uploadHelp}</p>
      <p className="text-xs text-muted">{t.uploadPrivacy}</p>
      {ws.documents.length === 0 && <p className="text-sm text-muted">{t.noDocuments}</p>}
      {ws.documents.map((d) => (
        <DocumentCard
          key={d.id}
          doc={d}
          busy={!!actions.working}
          onOpen={() => actions.openDocument(d)}
          onRetry={() => actions.retryDocument(d)}
          onDelete={() => actions.deleteDocument(d)}
        />
      ))}
    </div>
  );
}
