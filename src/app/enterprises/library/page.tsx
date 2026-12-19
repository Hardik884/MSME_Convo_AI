import { Suspense } from "react";
import { LibraryView } from "@/components/LibraryView";
import { Spinner } from "@/components/ui";

export default function LibraryPage() {
  return (
    <Suspense fallback={<div className="p-6"><Spinner /></div>}>
      <LibraryView />
    </Suspense>
  );
}
