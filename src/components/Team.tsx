"use client";

import { Check, Copy, LogOut } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { goTo, supabaseBrowser } from "@/lib/supabase/client";
import { announceChange, type TeamChange, useReloadOnChange } from "@/lib/team-sync";
import { t } from "@/lib/strings";
import type { Member } from "@/lib/types";
import { Button, ErrorText, Input, Label, Spinner } from "@/components/ui";

type Team = { me: string; orgId: string; code: string; members: Member[] };

const TeamContext = createContext<Team | null>(null);

export function useTeam(): Team {
  const team = useContext(TeamContext);
  if (!team) throw new Error("useTeam must be used inside TeamProvider");
  return team;
}

async function signOut() {
  await supabaseBrowser().auth.signOut({ scope: "local" });
  goTo("/login");
}

/** Loads the signed-in person's team and keeps every open screen in sync with it. */
export function TeamProvider({ children }: { children: React.ReactNode }) {
  const [team, setTeam] = useState<Team | "none" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const db = supabaseBrowser();
    const { data: s } = await db.auth.getSession();
    const me = s.session?.user.id;
    if (!me) return goTo("/login");
    const [org, members] = await Promise.all([
      db.from("organisations").select("id, join_code").limit(1).maybeSingle(),
      db.from("members").select("user_id, role, name, email").order("created_at"),
    ]);
    const failed = org.error ?? members.error;
    if (failed) return setError(failed.message);
    setError("");
    setTeam(org.data ? { me, orgId: org.data.id, code: org.data.join_code, members: (members.data ?? []) as Member[] } : "none");
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data on mount
    load();
  }, [load]);
  useReloadOnChange(["members"], load);

  const orgId = team && team !== "none" ? team.orgId : null;
  useEffect(() => {
    if (!orgId) return;
    const db = supabaseBrowser();
    const channel = db
      .channel(`team:${orgId}`, { config: { private: true } })
      .on("broadcast", { event: "changed" }, ({ payload }) => announceChange(payload as TeamChange));
    let stopped = false;
    void db.realtime.setAuth().then(() => {
      // Each (re)connection reloads, so nothing that changed while offline is missed.
      if (!stopped) channel.subscribe((status) => status === "SUBSCRIBED" && announceChange(null));
    });
    // Phones pause the connection when the screen is off.
    const onVisible = () => document.visibilityState === "visible" && announceChange(null);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      void db.removeChannel(channel);
    };
  }, [orgId]);

  if (team === "none") return <JoinTeam onJoined={load} />;
  if (!team) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6">
        {error ? (
          <>
            <ErrorText>{error}</ErrorText>
            <Button variant="secondary" size="sm" onClick={load}>
              {t.retry}
            </Button>
          </>
        ) : (
          <Spinner />
        )}
      </div>
    );
  }
  return <TeamContext value={team}>{children}</TeamContext>;
}

/** Shown when an account exists but is not in the team yet (wrong code at sign-up, or removed). */
function JoinTeam({ onJoined }: { onJoined: () => Promise<void> }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error } = await supabaseBrowser().rpc("join_team", { p_code: code });
    if (error) setError(error.message);
    else if (!data) setError(t.wrongTeamCode);
    else await onJoined();
    setBusy(false);
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center p-6">
      <h1 className="text-center text-3xl font-medium tracking-tight">{t.joinTitle}</h1>
      <p className="mt-2 text-center text-muted">{t.joinHelp}</p>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-4">
        <div>
          <Label htmlFor="join-code">{t.teamCode}</Label>
          <Input
            id="join-code"
            required
            autoComplete="off"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="uppercase tracking-widest"
          />
        </div>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy} className="py-3">
          {busy ? <Spinner /> : t.joinTeam}
        </Button>
        <Button type="button" variant="ghost" onClick={signOut}>
          {t.signOut}
        </Button>
      </form>
    </main>
  );
}

/** Team part of the Settings sheet: who is in, the code to invite others, sign out. */
export function TeamSettings() {
  const { me, code, members } = useTeam();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const isOwner = members.some((m) => m.user_id === me && m.role === "owner");

  async function remove(m: Member) {
    if (!confirm(t.confirmRemoveMember(m.name ?? t.teamMember))) return;
    const { error } = await supabaseBrowser().rpc("remove_member", { p_user: m.user_id });
    setError(error?.message ?? "");
    announceChange({ table: "members", op: "DELETE", id: null, enterprise_id: null });
  }

  return (
    <>
      <div>
        <Label>{t.teamCode}</Label>
        <div className="flex items-center gap-3">
          <span className="text-lg font-semibold tracking-widest">{code}</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t.copied : t.copy}
          </Button>
        </div>
        <p className="mt-1.5 text-muted">{t.shareCodeHelp}</p>
      </div>
      <div>
        <Label>{t.teamMembers(members.length)}</Label>
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {members.map((m) => (
            <li key={m.user_id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {m.name}
                  {m.user_id === me && <span className="font-normal text-muted"> ({t.you})</span>}
                </span>
                <span className="block truncate text-xs text-muted">{m.email}</span>
              </span>
              {m.role === "owner" && <span className="text-xs text-muted">{t.owner}</span>}
              {isOwner && m.user_id !== me && (
                <Button size="sm" variant="ghost" onClick={() => remove(m)}>
                  {t.remove}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
      <ErrorText>{error}</ErrorText>
      <Button variant="secondary" size="sm" className="self-start" onClick={signOut}>
        <LogOut size={14} /> {t.signOut}
      </Button>
    </>
  );
}
