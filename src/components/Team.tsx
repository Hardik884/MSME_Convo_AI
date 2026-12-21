"use client";

import { LogOut } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { goTo, supabaseBrowser } from "@/lib/supabase/client";
import { announceChange, type TeamChange, useReloadOnChange } from "@/lib/team-sync";
import { t } from "@/lib/strings";
import type { JoinRequest, Member } from "@/lib/types";
import { Button, ErrorText, Label, Spinner } from "@/components/ui";

/** `waiting` is empty for everyone except the owner, who approves new people. */
type Team = { me: string; orgId: string; members: Member[]; waiting: JoinRequest[] };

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
  const [team, setTeam] = useState<Team | "waiting" | "none" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const db = supabaseBrowser();
    const { data: s } = await db.auth.getSession();
    const me = s.session?.user.id;
    if (!me) return goTo("/login");
    const [org, members, requests] = await Promise.all([
      db.from("organisations").select("id").limit(1).maybeSingle(),
      db.from("members").select("user_id, role, name, email").order("created_at"),
      db.from("join_requests").select("user_id, name, email").order("created_at"),
    ]);
    const failed = org.error ?? members.error ?? requests.error;
    if (failed) return setError(failed.message);
    setError("");
    const waiting = (requests.data ?? []) as JoinRequest[];
    if (org.data) setTeam({ me, orgId: org.data.id, members: (members.data ?? []) as Member[], waiting });
    else setTeam(waiting.length ? "waiting" : "none");
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data on mount
    load();
  }, [load]);
  useReloadOnChange(["members", "join_requests"], load);

  const orgId = team && typeof team === "object" ? team.orgId : null;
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

  if (team === "none" || team === "waiting") return <WaitingRoom asked={team === "waiting"} reload={load} />;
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

/** Shown until the owner approves the account. Opens the app by itself once approved. */
function WaitingRoom({ asked, reload }: { asked: boolean; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && void reload(), 8000);
    return () => clearInterval(timer);
  }, [reload]);

  async function ask() {
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("request_to_join");
    setError(error?.message ?? "");
    await reload();
    setBusy(false);
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center p-6">
      <h1 className="text-center text-3xl font-medium tracking-tight">{asked ? t.waitingTitle : t.notInTeamTitle}</h1>
      <p className="mt-2 text-center text-muted">{asked ? t.waitingHelp : t.notInTeamHelp}</p>
      <div className="mt-8 flex flex-col gap-4">
        <ErrorText>{error}</ErrorText>
        {!asked && (
          <Button disabled={busy} className="py-3" onClick={ask}>
            {busy ? <Spinner /> : t.askToJoin}
          </Button>
        )}
        <Button variant={asked ? "secondary" : "ghost"} onClick={signOut}>
          {t.signOut}
        </Button>
      </div>
    </main>
  );
}

/** Team part of the Settings sheet: who is waiting, who is in, sign out. */
export function TeamSettings() {
  const { me, members, waiting } = useTeam();
  const [error, setError] = useState("");
  const isOwner = members.some((m) => m.user_id === me && m.role === "owner");

  async function run(rpc: string, args: Record<string, unknown>) {
    const { error } = await supabaseBrowser().rpc(rpc, args);
    setError(error?.message ?? "");
    announceChange({ table: "members", op: "UPDATE", id: null, enterprise_id: null });
  }

  return (
    <>
      {waiting.length > 0 && (
        <div>
          <Label>{t.waitingPeople(waiting.length)}</Label>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {waiting.map((w) => (
              <PersonRow key={w.user_id} name={w.name} email={w.email}>
                <Button size="sm" variant="ghost" onClick={() => run("answer_join_request", { p_user: w.user_id, p_approve: false })}>
                  {t.decline}
                </Button>
                <Button size="sm" onClick={() => run("answer_join_request", { p_user: w.user_id, p_approve: true })}>
                  {t.approve}
                </Button>
              </PersonRow>
            ))}
          </ul>
          <p className="mt-1.5 text-muted">{t.approveHelp}</p>
        </div>
      )}
      <div>
        <Label>{t.teamMembers(members.length)}</Label>
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {members.map((m) => (
            <PersonRow key={m.user_id} name={m.user_id === me ? `${m.name} (${t.you})` : m.name} email={m.email}>
              {m.role === "owner" && <span className="text-xs text-muted">{t.owner}</span>}
              {isOwner && m.user_id !== me && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => confirm(t.confirmRemoveMember(m.name ?? t.teamMember)) && run("remove_member", { p_user: m.user_id })}
                >
                  {t.remove}
                </Button>
              )}
            </PersonRow>
          ))}
        </ul>
        {isOwner && <p className="mt-1.5 text-muted">{t.addPeopleHelp}</p>}
      </div>
      <ErrorText>{error}</ErrorText>
      <Button variant="secondary" size="sm" className="self-start" onClick={signOut}>
        <LogOut size={14} /> {t.signOut}
      </Button>
    </>
  );
}

function PersonRow({ name, email, children }: { name: string | null; email: string | null; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 px-4 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{name}</span>
        <span className="block truncate text-xs text-muted">{email}</span>
      </span>
      {children}
    </li>
  );
}
