import { t } from "@/lib/strings";

// On mobile the sidebar fills the screen on this route; on desktop this hint shows beside it.
export default function EnterprisesPage() {
  return (
    <div className="hidden flex-1 items-center justify-center p-8 text-center text-muted md:flex">
      <div>
        <p className="text-lg font-medium text-fg">{t.appName}</p>
        <p className="mt-1 text-sm">Select an enterprise or create a new one.</p>
      </div>
    </div>
  );
}
