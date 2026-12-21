"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { goTo, supabaseBrowser } from "@/lib/supabase/client";
import { t } from "@/lib/strings";
import { Button, ErrorText, IconButton, Input, Label, Spinner } from "@/components/ui";

export default function LoginPage() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [form, setForm] = useState({ name: "", email: "", password: "", code: "" });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const isNew = mode === "up";

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const auth = supabaseBrowser().auth;
    const email = form.email.trim();
    const { data, error } = isNew
      ? await auth.signUp({
          email,
          password: form.password,
          options: { data: { name: form.name.trim(), team_code: form.code.trim() } },
        })
      : await auth.signInWithPassword({ email, password: form.password });
    if (error) {
      setBusy(false);
      return setError(error.code === "invalid_credentials" ? t.wrongPassword : error.message);
    }
    if (!data.session) {
      // Only when "Confirm email" is switched on in Supabase.
      setBusy(false);
      setMode("in");
      return setNotice(t.confirmEmail);
    }
    goTo("/enterprises");
  }

  return (
    <main className="flex min-h-dvh flex-1 flex-col px-6 py-6">
      <p className="text-[17px] font-semibold tracking-tight">{t.appName}</p>
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
        <h1 className="text-center text-3xl font-medium tracking-tight">{isNew ? t.signUpTitle : t.signInTitle}</h1>
        <p className="mt-2 text-center text-muted">{isNew ? t.signUpHelp : t.signInHelp}</p>
        <form onSubmit={submit} className="mt-8 flex flex-col gap-4">
          {isNew && (
            <div>
              <Label htmlFor="name">{t.yourName}</Label>
              <Input id="name" required maxLength={80} autoComplete="name" value={form.name} onChange={set("name")} />
            </div>
          )}
          <div>
            <Label htmlFor="email">{t.email}</Label>
            <Input id="email" type="email" required autoComplete="email" value={form.email} onChange={set("email")} />
          </div>
          <div>
            <Label htmlFor="password">{t.password}</Label>
            <div className="relative">
              <Input
                id="password"
                type={show ? "text" : "password"}
                required
                minLength={isNew ? 8 : undefined}
                autoComplete={isNew ? "new-password" : "current-password"}
                value={form.password}
                onChange={set("password")}
                className="pr-12"
              />
              <IconButton
                label={show ? t.hidePassword : t.showPassword}
                onClick={() => setShow((s) => !s)}
                className="absolute inset-y-0 right-1 my-auto"
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </IconButton>
            </div>
            {isNew && <p className="mt-1.5 text-xs text-muted">{t.passwordHelp}</p>}
          </div>
          {isNew && (
            <div>
              <Label htmlFor="code">{t.teamCode}</Label>
              <Input id="code" required autoComplete="off" value={form.code} onChange={set("code")} className="uppercase tracking-widest" />
              <p className="mt-1.5 text-xs text-muted">{t.teamCodeHelp}</p>
            </div>
          )}
          <ErrorText>{error}</ErrorText>
          {notice && <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">{notice}</p>}
          <Button type="submit" disabled={busy} className="mt-2 py-3">
            {busy ? <Spinner /> : isNew ? t.createAccount : t.signIn}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted">
          {isNew ? t.haveAccount : t.noAccount}{" "}
          <button
            type="button"
            className="font-medium text-fg underline-offset-4 hover:underline"
            onClick={() => {
              setMode(isNew ? "in" : "up");
              setError("");
              setNotice("");
            }}
          >
            {isNew ? t.signIn : t.createAccount}
          </button>
        </p>
      </div>
    </main>
  );
}
