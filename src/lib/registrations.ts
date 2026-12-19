// Registration and finance checklist. Only the status is stored – never ID or account numbers.

export const REGISTRATION_ITEMS = {
  udyam: "Udyam registration",
  gst: "GST registration",
  fssai: "FSSAI licence (food)",
  trade_licence: "Shop / trade licence",
  business_bank_account: "Bank account used for the business",
  upi_payments: "Accepts UPI payments",
  existing_loan: "Has an existing loan",
  shg_member: "Member of an SHG / producer group",
  insurance: "Business or health insurance",
} as const;

export type RegistrationKey = keyof typeof REGISTRATION_ITEMS;
export const REGISTRATION_STATUSES = ["yes", "no", "applied", "not_needed", "unknown"] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];
export type Registrations = Partial<Record<RegistrationKey, { status: RegistrationStatus; note?: string }>>;

export const STATUS_LABEL: Record<RegistrationStatus, string> = {
  yes: "Yes",
  no: "No",
  applied: "Applied",
  not_needed: "Not needed",
  unknown: "Not known",
};

export function normalizeRegistrations(raw: unknown): Registrations {
  const out: Registrations = {};
  if (!raw || typeof raw !== "object") return out;
  for (const key of Object.keys(REGISTRATION_ITEMS) as RegistrationKey[]) {
    const v = (raw as Record<string, unknown>)[key] as { status?: unknown; note?: unknown } | undefined;
    if (v && REGISTRATION_STATUSES.includes(v.status as RegistrationStatus)) {
      out[key] = { status: v.status as RegistrationStatus, ...(typeof v.note === "string" && v.note ? { note: v.note } : {}) };
    }
  }
  return out;
}

/** The checklist as text for the AI briefing (only items that are known). */
export function registrationsToText(raw: unknown): string {
  const r = normalizeRegistrations(raw);
  const lines = (Object.keys(REGISTRATION_ITEMS) as RegistrationKey[])
    .filter((k) => r[k] && r[k]!.status !== "unknown")
    .map((k) => `- ${REGISTRATION_ITEMS[k]}: ${STATUS_LABEL[r[k]!.status]}${r[k]!.note ? ` (${r[k]!.note})` : ""}`);
  return lines.length ? lines.join("\n") : "(not recorded yet)";
}
