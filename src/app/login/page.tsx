"use client";

import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { t } from "@/lib/strings";
import { Button, Card, ErrorText, Input, Label } from "@/components/ui";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">{t.appName}</h1>
        <p className="mt-1 text-sm text-muted">{t.tagline}</p>
      </div>
      <Card>
        {sent ? (
          <p className="text-sm">{t.linkSent}</p>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold">{t.signInTitle}</h2>
              <p className="mt-1 text-sm text-muted">{t.signInHelp}</p>
            </div>
            <div>
              <Label htmlFor="email">{t.email}</Label>
              <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <ErrorText>{error}</ErrorText>
            <Button type="submit" disabled={busy || !email}>
              {t.sendLink}
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}
