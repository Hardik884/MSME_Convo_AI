// The six discovery sections and the fields we try to fill for each enterprise.

export const SECTIONS = [
  "business",
  "value_creation",
  "economics",
  "operations",
  "aspirations",
  "constraints_opportunities",
] as const;

export type SectionKey = (typeof SECTIONS)[number];

export const SECTION_INFO: Record<
  SectionKey,
  { title: string; question: string; fields: Record<string, string> }
> = {
  business: {
    title: "Business",
    question: "What does the enterprise actually do?",
    fields: {
      what_it_does: "What it does",
      products_services: "Products / services",
      years_operating: "Years operating",
      legal_status: "Registration / legal status",
      team_size: "Team size",
    },
  },
  value_creation: {
    title: "Value creation",
    question: "What does it sell, to whom and why do customers buy?",
    fields: {
      customers: "Customers",
      why_customers_buy: "Why customers buy",
      sales_channels: "Sales channels",
      pricing: "Pricing",
      competitors: "Competitors",
    },
  },
  economics: {
    title: "Economics",
    question: "How does it earn money and where does it spend money?",
    fields: {
      monthly_revenue: "Monthly revenue",
      major_costs: "Major costs",
      margins: "Margins",
      working_capital: "Working capital",
      finance_access: "Access to finance / loans",
    },
  },
  operations: {
    title: "Operations",
    question: "How does it make and deliver its products or services?",
    fields: {
      production_process: "Production process",
      raw_materials: "Raw materials and sourcing",
      capacity: "Production capacity / volume",
      equipment: "Equipment and premises",
      delivery: "Delivery and logistics",
    },
  },
  aspirations: {
    title: "Aspirations",
    question: "What does the entrepreneur want to achieve?",
    fields: {
      goals: "Goals",
      growth_plans: "Growth plans",
      timeline: "Timeline",
      motivation: "Personal motivation",
    },
  },
  constraints_opportunities: {
    title: "Constraints & opportunities",
    question: "What is preventing progress or could enable further progress?",
    fields: {
      key_constraints: "Key constraints",
      opportunities: "Opportunities",
      risks: "Risks",
      support_available: "Support / schemes available",
    },
  },
};

export type SectionData = { fields: Record<string, string>; completeness: number };
export type Profile = Record<SectionKey, SectionData>;

export function isSection(s: string): s is SectionKey {
  return (SECTIONS as readonly string[]).includes(s);
}

/** Fill in any missing sections/fields so the UI and prompts can rely on the shape. */
export function normalizeProfile(raw: unknown): Profile {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = {} as Profile;
  for (const key of SECTIONS) {
    const sec = (src[key] && typeof src[key] === "object" ? src[key] : {}) as {
      fields?: Record<string, unknown>;
    };
    const fields: Record<string, string> = {};
    for (const [k, v] of Object.entries(sec.fields ?? {})) {
      if (typeof v === "string" && v.trim()) fields[k] = v.trim();
    }
    out[key] = { fields, completeness: 0 };
  }
  return withCompleteness(out);
}

/** Completeness = share of the known fields that have a value (0-100). */
export function withCompleteness(profile: Profile): Profile {
  const out = { ...profile };
  for (const key of SECTIONS) {
    const known = Object.keys(SECTION_INFO[key].fields);
    const filled = known.filter((f) => profile[key].fields[f]?.trim()).length;
    out[key] = { ...profile[key], completeness: Math.round((filled / known.length) * 100) };
  }
  return out;
}

export function overallCompleteness(profile: Profile): number {
  const p = withCompleteness(profile);
  return Math.round(SECTIONS.reduce((s, k) => s + p[k].completeness, 0) / SECTIONS.length);
}

export function setField(profile: Profile, section: SectionKey, field: string, value: string): Profile {
  const next: Profile = { ...profile, [section]: { ...profile[section], fields: { ...profile[section].fields } } };
  if (value.trim()) next[section].fields[field] = value.trim();
  else delete next[section].fields[field];
  return withCompleteness(next);
}

/** Sections sorted from least to most complete – used to steer follow-up questions. */
export function weakestSections(profile: Profile, n = 2): SectionKey[] {
  const p = withCompleteness(profile);
  return [...SECTIONS].sort((a, b) => p[a].completeness - p[b].completeness).slice(0, n);
}

export function fieldLabel(section: SectionKey, field: string): string {
  return SECTION_INFO[section].fields[field] ?? field.replace(/_/g, " ");
}

/** Plain-text rendering of the profile for prompts. */
export function profileToText(profile: Profile): string {
  return SECTIONS.map((key) => {
    const info = SECTION_INFO[key];
    const sec = profile[key];
    const known = Object.keys(info.fields).map(
      (f) => `  - ${info.fields[f]} [${f}]: ${sec.fields[f] ?? "(unknown)"}`,
    );
    const extra = Object.keys(sec.fields)
      .filter((f) => !(f in info.fields))
      .map((f) => `  - ${f}: ${sec.fields[f]}`);
    return `${info.title} (${sec.completeness}% complete)\n${[...known, ...extra].join("\n")}`;
  }).join("\n\n");
}
