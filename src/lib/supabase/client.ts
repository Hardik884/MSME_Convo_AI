"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

/** Browser Supabase client (one per tab). Row Level Security protects the data. */
export function supabaseBrowser(): SupabaseClient {
  if (!client) {
    client = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
  }
  return client;
}

/**
 * Moves to a page with a full load. Used when signing in or out, so the server sees the new
 * session and nothing from the previous person stays on screen.
 */
export function goTo(path: "/login" | "/enterprises") {
  window.location.assign(path);
}
