import { Suspense } from "react";
import { Workspace } from "@/components/workspace/Workspace";

// Waits for the signed-in team to load in the browser, so it cannot appear instantly.
export const instant = false;

export default function EnterpriseWorkspacePage() {
  return (
    <Suspense fallback={<div className="flex-1 p-6 text-sm text-muted">Loading…</div>}>
      <Workspace />
    </Suspense>
  );
}
