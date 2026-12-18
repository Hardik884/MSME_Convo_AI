"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { normalizeProfile } from "@/lib/profile";
import { SECTORS, t } from "@/lib/strings";
import { FIRST_MESSAGE_KEY } from "@/lib/types";
import { Button, Card, ErrorText, Input, Label, Textarea } from "@/components/ui";
import { ENTERPRISES_CHANGED } from "@/components/EnterpriseSidebar";

export default function NewEnterprisePage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", contact_person: "", location: "", sector: "", description: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const db = supabaseBrowser();
    const { data: member, error: mErr } = await db.from("members").select("org_id").limit(1).single();
    if (mErr || !member) {
      setBusy(false);
      return setError(mErr?.message ?? "No organisation found for your account.");
    }
    const clean = (v: string) => v.trim() || null;
    const { data, error } = await db
      .from("enterprises")
      .insert({
        org_id: member.org_id,
        name: form.name.trim(),
        contact_person: clean(form.contact_person),
        location: clean(form.location),
        sector: clean(form.sector),
        description: clean(form.description),
        profile: normalizeProfile({}),
      })
      .select("id")
      .single();
    if (error || !data) {
      setBusy(false);
      return setError(error?.message ?? "Could not create enterprise.");
    }
    // The workspace sends the description as the first chat message, so the AI
    // extracts information and proposes profile updates through the normal chat flow.
    if (form.description.trim()) sessionStorage.setItem(FIRST_MESSAGE_KEY(data.id), form.description.trim());
    window.dispatchEvent(new Event(ENTERPRISES_CHANGED));
    router.push(`/enterprises/${data.id}`);
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <form onSubmit={submit} className="mx-auto flex max-w-xl flex-col gap-4 p-4 md:p-8">
        <Link href="/enterprises" className="text-sm text-muted md:hidden">
          ← {t.enterprises}
        </Link>
        <div>
          <h1 className="text-2xl font-semibold">{t.newEnterprise}</h1>
          <p className="mt-1 text-sm text-muted">{t.newEnterpriseHelp}</p>
        </div>
        <div>
          <Label htmlFor="name">{t.nameLabel} *</Label>
          <Input id="name" required placeholder={t.namePlaceholder} value={form.name} onChange={set("name")} />
        </div>
        <div>
          <Label htmlFor="contact">{t.contactLabel}</Label>
          <Input id="contact" placeholder={t.contactPlaceholder} value={form.contact_person} onChange={set("contact_person")} />
        </div>
        <div>
          <Label htmlFor="location">{t.locationLabel}</Label>
          <Input id="location" placeholder={t.locationPlaceholder} value={form.location} onChange={set("location")} />
        </div>
        <div>
          <Label htmlFor="sector">{t.sectorLabel}</Label>
          <Input id="sector" list="sectors" placeholder={t.sectorPlaceholder} value={form.sector} onChange={set("sector")} />
          <datalist id="sectors">
            {SECTORS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <div>
          <Label htmlFor="description">{t.descriptionLabel}</Label>
          <Textarea id="description" rows={4} placeholder={t.descriptionPlaceholder} value={form.description} onChange={set("description")} />
        </div>
        <Card className="bg-surface-2">
          <p className="font-medium">✦ {t.aiAssistTitle}</p>
          <p className="mt-1 text-sm text-muted">{t.aiAssistBody}</p>
        </Card>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy || !form.name.trim()}>
          {busy ? t.creating : t.createEnterprise}
        </Button>
      </form>
    </div>
  );
}
