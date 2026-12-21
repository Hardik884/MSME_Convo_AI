"use client";

import { useEffect, useRef } from "react";

/** A note from the database that a teammate (or this device) changed something. */
export type TeamChange = { table: string; op: "INSERT" | "UPDATE" | "DELETE"; id: string | null; enterprise_id: string | null };

const EVENT = "team:changed";

/** `null` means "reload everything": the connection was lost or the phone was asleep. */
export function announceChange(change: TeamChange | null) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: change }));
}

/** Calls `onChange` for every team change while the component is on screen. */
export function useTeamSync(onChange: (change: TeamChange | null) => void) {
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => {
    const listen = (e: Event) => latest.current((e as CustomEvent<TeamChange | null>).detail);
    window.addEventListener(EVENT, listen);
    return () => window.removeEventListener(EVENT, listen);
  }, []);
}

/** Reloads a list shortly after any of these tables change (many changes in a row cause one reload). */
export function useReloadOnChange(tables: string[], reload: () => unknown) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useTeamSync((change) => {
    if (change && !tables.includes(change.table)) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void reload(), 400);
  });
}
