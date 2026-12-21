import { LibraryBig, SquarePen } from "lucide-react";
import Link from "next/link";
import { t } from "@/lib/strings";

// On mobile the sidebar fills the screen on this route; on desktop this shows beside it.
// Waits for the signed-in team to load in the browser, so it cannot appear instantly.
export const instant = false;

export default function EnterprisesPage() {
  return (
    <div className="hidden flex-1 flex-col items-center justify-center gap-7 p-8 text-center md:flex">
      <div>
        <p className="text-3xl font-medium tracking-tight">{t.startTitle}</p>
        <p className="mt-2 text-muted">{t.startHelp}</p>
      </div>
      <div className="flex gap-2">
        <Link
          href="/enterprises/new"
          className="inline-flex items-center gap-2 rounded-full bg-fg px-5 py-2.5 text-sm font-medium text-bg transition-colors hover:bg-white/85"
        >
          <SquarePen size={16} /> {t.newEnterprise}
        </Link>
        <Link
          href="/enterprises/library"
          className="inline-flex items-center gap-2 rounded-full border border-line px-5 py-2.5 text-sm font-medium transition-colors hover:bg-surface-2"
        >
          <LibraryBig size={16} /> {t.library}
        </Link>
      </div>
    </div>
  );
}
