import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Supabase client for route handlers, acting as the signed-in user (RLS applies). */
async function supabaseServer(): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // Called from a context that cannot set cookies; the proxy refreshes them.
          }
        },
      },
    },
  );
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Returns a client acting as the signed-in team member. Others get an error, so they cannot use the AI quota. */
export async function requireMember(): Promise<SupabaseClient> {
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  if (!data.user) throw new HttpError(401, "Please sign in again.");
  const { data: member } = await db.from("members").select("org_id").eq("user_id", data.user.id).limit(1).maybeSingle();
  if (!member) throw new HttpError(403, "Your account is not in the team. Sign out and sign in again.");
  return db;
}

/** Turns thrown errors into JSON responses for route handlers. */
export function errorResponse(err: unknown): Response {
  const status = err instanceof HttpError ? err.status : 500;
  const message = err instanceof Error ? err.message : "Something went wrong.";
  if (status === 500) console.error(err);
  return Response.json({ error: message }, { status });
}
