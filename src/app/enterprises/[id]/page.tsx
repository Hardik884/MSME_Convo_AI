import { Suspense } from "react";
import { Workspace } from "@/components/workspace/Workspace";

export default function EnterpriseWorkspacePage() {
  return (
    <Suspense fallback={<div className="flex-1 p-6 text-sm text-muted">Loading…</div>}>
      <Workspace />
    </Suspense>
  );
}
