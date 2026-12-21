import { Suspense } from "react";
import { LibraryView } from "@/components/LibraryView";
import { Spinner } from "@/components/ui";

// Waits for the signed-in team to load in the browser, so it cannot appear instantly.
export const instant = false;

export default function LibraryPage() {
  return (
    <Suspense fallback={<div className="p-6"><Spinner /></div>}>
      <LibraryView />
    </Suspense>
  );
}
