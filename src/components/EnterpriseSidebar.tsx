"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { normalizeProfile, overallCompleteness } from "@/lib/profile";
import { t } from "@/lib/strings";
import type { Enterprise } from "@/lib/types";
import { InstallButton } from "@/components/AppChrome";
import { Button, cn, ErrorText, Input, Label, Progress, Sheet } from "@/components/ui";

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
      <div className="flex items-center justify-between gap-2 px-4 pt-4">
        <h1 className="mr-auto text-lg font-semibold">{t.enterprises}</h1>
        <InstallButton />
        <Button variant="ghost" size="sm" onClick={() => setSettingsOpen(true)} aria-label="Account and organisation">
          ⚙︎
        </Button>
      </div>
      <div className="flex flex-col gap-2 p-4">
        <Link href="/enterprises/new" className="rounded-xl bg-accent px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-accent-strong">
          + {t.newEnterprise}
        </Link>
        <Link
          href="/enterprises/library"
          className={cn(
            "rounded-xl border border-line px-4 py-2 text-center text-sm font-medium hover:bg-surface-2",
            pathname === "/enterprises/library" && "bg-surface-2",
          )}
        >
          📚 {t.library}
        </Link>
        <Input placeholder={t.search} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t.search} />
      </div>
      <ErrorText>{error}</ErrorText>
      <nav className="flex-1 overflow-y-auto px-2 pb-4">
        {items === null && <p className="px-2 text-sm text-muted">Loading…</p>}
        {items?.length === 0 && (
          <div className="flex flex-col gap-2 px-2">
            <p className="text-sm text-muted">{t.noEnterprises}</p>
            <DemoButton onDone={load} />
          </div>
        )}
        <ul className="flex flex-col gap-1">
          {filtered.map((e) => {
            const active = pathname === `/enterprises/${e.id}`;
            const pct = overallCompleteness(normalizeProfile(e.profile));
            return (
              <li key={e.id}>
                <Link
                  href={`/enterprises/${e.id}`}
                  className={cn("block rounded-xl px-3 py-2.5 hover:bg-surface-2", active && "bg-surface-2")}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium">{e.name}</span>
                    <span className="shrink-0 text-xs text-muted">{timeAgo(e.last_activity_at)}</span>
                  </div>
                  <div className="truncate text-xs text-muted">
                    {[e.sector, e.location].filter(Boolean).join(" · ") || "—"}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Progress value={pct} />
                    <span className="shrink-0 text-[11px] text-muted">{pct}%</span>
                  </div>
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

function OrgSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [org, setOrg] = useState<{ name: string; join_code: string } | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    const db = supabaseBrowser();
    db.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
    db.from("organisations").select("name, join_code").limit(1).single().then(({ data }) => setOrg(data));
  }, [open]);

  async function join() {
    setMsg("");
    const { error } = await supabaseBrowser().rpc("join_organisation", { p_code: code });
    if (error) return setMsg(error.message);
    window.dispatchEvent(new Event(ENTERPRISES_CHANGED));
    onClose();
    router.push("/enterprises");
  }

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.replace("/login");
  }

  return (
    <Sheet open={open} onClose={onClose} title={org?.name ?? "Organisation"}>
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-muted">Signed in as {email}</p>
        {org && (
          <div>
            <Label>{t.yourJoinCode}</Label>
            <code className="rounded-lg bg-surface-2 px-3 py-1.5 text-base tracking-widest">{org.join_code}</code>
          </div>
        )}
        <div>
          <Label htmlFor="join">{t.joinOrg}</Label>
          <div className="flex gap-2">
            <Input id="join" placeholder={t.joinCode} value={code} onChange={(e) => setCode(e.target.value)} />
            <Button onClick={join} disabled={!code.trim()}>
              {t.join}
            </Button>
          </div>
          <p className="mt-1 text-xs text-muted">Joining moves you out of your current organisation.</p>
        </div>
        <div>
          <Label>{t.demoData}</Label>
          <DemoButton
            onDone={() => {
              window.dispatchEvent(new Event(ENTERPRISES_CHANGED));
              onClose();
            }}
          />
        </div>
        <ErrorText>{msg}</ErrorText>
        <Button variant="secondary" onClick={signOut}>
          {t.signOut}
        </Button>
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
