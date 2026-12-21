"use client";

import { ChartNoAxesColumn, LibraryBig, Search, Settings, SquarePen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { normalizeProfile, overallCompleteness } from "@/lib/profile";
import { t } from "@/lib/strings";
import type { Enterprise } from "@/lib/types";
import { useReloadOnChange } from "@/lib/team-sync";
import { InstallButton } from "@/components/AppChrome";
import { TeamSettings } from "@/components/Team";
import { Button, cn, ErrorText, IconButton, Label, ProgressRing, Sheet } from "@/components/ui";

export const ENTERPRISES_CHANGED = "enterprises:changed";

export function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-IN");
}

export function EnterpriseSidebar() {
  const pathname = usePathname();
  const [items, setItems] = useState<Enterprise[] | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabaseBrowser()
      .from("enterprises")
      .select("id, org_id, name, contact_person, location, sector, description, status, profile, last_activity_at, created_at")
      .order("last_activity_at", { ascending: false });
    if (error) setError(error.message);
    else setItems(data as Enterprise[]);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data on mount
    load();
    window.addEventListener(ENTERPRISES_CHANGED, load);
    return () => window.removeEventListener(ENTERPRISES_CHANGED, load);
  }, [load]);
  useReloadOnChange(["enterprises"], load);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!items) return [];
    if (!q) return items;
    return items.filter((e) =>
      [e.name, e.contact_person, e.location, e.sector].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [items, query]);

  const onListPage = pathname === "/enterprises";

  return (
    <aside
      className={cn(
        "flex-col border-line md:flex md:w-80 md:shrink-0 md:border-r",
        onListPage ? "flex w-full" : "hidden",
      )}
    >
      <div className="flex items-center gap-1 py-3 pl-5 pr-3">
        <span className="mr-auto truncate text-[17px] font-semibold tracking-tight">{t.appName}</span>
        <InstallButton />
        <IconButton label={t.settings} onClick={() => setSettingsOpen(true)}>
          <Settings size={18} />
        </IconButton>
      </div>
      <div className="flex flex-col gap-0.5 px-2">
        <NavLink href="/enterprises/new" active={pathname === "/enterprises/new"} icon={<SquarePen size={18} />}>
          {t.newEnterprise}
        </NavLink>
        <NavLink href="/enterprises/progress" active={pathname === "/enterprises/progress"} icon={<ChartNoAxesColumn size={18} />}>
          {t.teamProgress}
        </NavLink>
        <NavLink href="/enterprises/library" active={pathname === "/enterprises/library"} icon={<LibraryBig size={18} />}>
          {t.library}
        </NavLink>
        <label className="flex items-center gap-3 rounded-xl px-3 text-fg-2 transition-colors focus-within:bg-surface-2 hover:bg-surface-2">
          <Search size={18} className="shrink-0" />
          <input
            type="search"
            placeholder={t.search}
            aria-label={t.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent py-2.5 text-base text-fg placeholder:text-fg-2 focus:outline-none md:text-[15px]"
          />
        </label>
      </div>
      <h1 className="px-5 pb-2 pt-6 text-sm font-medium text-muted">{t.enterprises}</h1>
      <ErrorText>{error}</ErrorText>
      <nav className="flex-1 overflow-y-auto px-2 pb-4">
        {items === null && <p className="px-3 text-sm text-muted">Loading…</p>}
        {items?.length === 0 && (
          <div className="flex flex-col items-start gap-3 px-3">
            <p className="text-sm text-muted">{t.noEnterprises}</p>
            <DemoButton onDone={load} />
          </div>
        )}
        <ul className="flex flex-col gap-0.5">
          {filtered.map((e) => {
            const active = pathname === `/enterprises/${e.id}`;
            const pct = overallCompleteness(normalizeProfile(e.profile));
            return (
              <li key={e.id}>
                <Link
                  href={`/enterprises/${e.id}`}
                  className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-2", active && "bg-surface-2")}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{e.name}</span>
                    <span className="block truncate text-[13px] text-muted">
                      {[timeAgo(e.last_activity_at), e.sector, e.location].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <ProgressRing value={pct} label={`${pct}% ${t.profileComplete}`} />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <OrgSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </aside>
  );
}

function NavLink({ href, active, icon, children }: { href: string; active: boolean; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition-colors hover:bg-surface-2",
        active ? "bg-surface-2 text-fg" : "text-fg-2",
      )}
    >
      <span className="shrink-0">{icon}</span>
      {children}
    </Link>
  );
}

function OrgSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={t.settings}>
      <div className="flex flex-col gap-6 text-sm">
        <TeamSettings />
        <div>
          <Label>{t.demoData}</Label>
          <DemoButton
            onDone={() => {
              window.dispatchEvent(new Event(ENTERPRISES_CHANGED));
              onClose();
            }}
          />
        </div>
      </div>
    </Sheet>
  );
}

function DemoButton({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function seed() {
    setBusy(true);
    setError("");
    const { error } = await supabaseBrowser().rpc("seed_demo_enterprises");
    setBusy(false);
    if (error) return setError(error.message);
    onDone();
  }
  return (
    <>
      <Button variant="secondary" size="sm" onClick={seed} disabled={busy}>
        {busy ? t.creating : t.addDemo}
      </Button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
