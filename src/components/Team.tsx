"use client";

import { LogOut } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { goTo, supabaseBrowser } from "@/lib/supabase/client";
import { announceChange, type TeamChange, useReloadOnChange } from "@/lib/team-sync";
import { t } from "@/lib/strings";
import type { Member } from "@/lib/types";
import { Button, ErrorText, Label, Spinner } from "@/components/ui";

type Team = { me: string; orgId: string; members: Member[] };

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

/** The team, "not in team", or an error message. */
async function fetchTeam(me: string): Promise<Team | string> {
  const db = supabaseBrowser();
  const [org, members] = await Promise.all([
    db.from("organisations").select("id").limit(1).maybeSingle(),
    db.from("members").select("user_id, role, name, email").order("created_at"),
  ]);
  const failed = org.error ?? members.error;
  if (failed) return failed.message;
  return org.data ? { me, orgId: org.data.id, members: (members.data ?? []) as Member[] } : "not in team";
}

/** Loads the signed-in person's team and keeps every open screen in sync with it. */
export function TeamProvider({ children }: { children: React.ReactNode }) {
  const [team, setTeam] = useState<Team | null>(null);
  const [error, setError] = useState("");
  const joined = useRef(false);

  const load = useCallback(async () => {
    const db = supabaseBrowser();
    const { data: s } = await db.auth.getSession();
    const me = s.session?.user.id;
    if (!me) return goTo("/login");
    let found = await fetchTeam(me);
    // Every account belongs to the team. Joins one that is not in yet (made before sign-up was open).
    if (found === "not in team" && !joined.current) {
      joined.current = true;
      const { error } = await db.rpc("request_to_join");
      if (error) return setError(error.message);
      found = await fetchTeam(me);
    }
    if (typeof found === "object") {
      setError("");
      setTeam(found);
    } else setError(found === "not in team" ? t.notInTeam : found);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data on mount
    load();
  }, [load]);
  useReloadOnChange(["members"], load);

  const orgId = team?.orgId ?? null;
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

/** Team part of the Settings sheet: who is in, sign out. */
export function TeamSettings() {
  const { me, members } = useTeam();
  return (
    <>
      <div>
        <Label>{t.teamMembers(members.length)}</Label>
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {members.map((m) => (
            <PersonRow key={m.user_id} name={m.user_id === me ? `${m.name} (${t.you})` : m.name} email={m.email}>
              {m.role === "owner" && <span className="text-xs text-muted">{t.owner}</span>}
            </PersonRow>
          ))}
        </ul>
        <p className="mt-1.5 text-muted">{t.addPeopleHelp}</p>
      </div>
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
