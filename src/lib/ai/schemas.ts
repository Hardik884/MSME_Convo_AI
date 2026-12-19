import { z } from "zod";
import { SECTIONS } from "@/lib/profile";

// JSON shapes we ask the model for. Kept lenient (coercion, defaults) because
// free models are not always exact; anything invalid is dropped, not fatal.

const str = z.preprocess((v) => (v === null || v === undefined ? "" : String(v)), z.string());
const optStr = z.preprocess((v) => (v === null || v === undefined || v === "" ? null : String(v)), z.string().nullable());
const scale = z.coerce.number().int().min(1).max(5).catch(3);

export const SectionEnum = z.enum(SECTIONS);

export const FactSchema = z.object({
  section: SectionEnum,
  statement: z.string().min(3),
  value: optStr.default(null),
  unit: optStr.default(null),
  confidence: z.coerce.number().min(0).max(1).catch(0.7).default(0.7),
});

export const ProposalSchema = z.object({
  section: SectionEnum,
  field: z.string().min(1),
  new_value: z.string().min(1),
  reason: str.default(""),
});

export const OutcomeReportSchema = z.object({
  problem_id: optStr.default(null),
  what_happened: z.string().min(3),
  result: z.enum(["worked", "partly", "failed", "unknown"]).catch("unknown"),
  learnings: optStr.default(null),
});

/** Drops invalid items from an array instead of failing the whole object. */
function lenientArray<T extends z.ZodType>(item: T) {
  return z.preprocess(
    (v) => (Array.isArray(v) ? v.filter((x) => item.safeParse(x).success) : []),
    z.array(item),
  );
}

export const ExtractionSchema = z.object({
  facts: lenientArray(FactSchema).default([]),
  proposals: lenientArray(ProposalSchema).default([]),
  outcome: OutcomeReportSchema.nullable().catch(null).default(null),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

export const DocumentReadSchema = z.object({
  doc_type: str.default("document"),
  summary: str.default(""),
  facts: lenientArray(FactSchema).default([]),
  proposals: lenientArray(ProposalSchema).default([]),
});
export type DocumentRead = z.infer<typeof DocumentReadSchema>;

export const LibraryReadSchema = z.object({
  doc_type: str.default("document"),
  summary: str.default(""),
});

export const SuggestionSchema = z.object({
  label: z.string().min(1).max(40),
  prompt: z.string().min(1),
});
export const SuggestionsSchema = lenientArray(SuggestionSchema);

export const ProblemsSchema = z.object({
  problems: lenientArray(
    z.object({
      title: z.string().min(3),
      description: str.default(""),
      evidence_fact_ids: z.array(z.string()).catch([]).default([]),
      severity: scale,
      priority: scale,
    }),
  ).default([]),
});
export type ProblemsResult = z.infer<typeof ProblemsSchema>;

export const SolutionsSchema = z.object({
  summary: str.default(""),
  solutions: lenientArray(
    z.object({
      title: z.string().min(3),
      description: str.default(""),
      pros: str.default(""),
      cons: str.default(""),
      est_cost: str.default(""),
      effort: str.default(""),
      impact: str.default(""),
      source_urls: z.array(z.string()).catch([]).default([]),
    }),
  ).default([]),
});
export type SolutionsResult = z.infer<typeof SolutionsSchema>;

export const OutputSchema = z.object({
  title: z.string().min(1),
  content: z.string().min(1),
});

export const OUTPUT_TYPES = {
  supplier_comparison: "Supplier comparison",
  message: "Message to supplier / buyer (English + Hindi)",
  costing: "Costing & margin sheet",
  scheme_checklist: "Scheme / loan eligibility checklist",
  action_plan: "Action plan with dates",
  product_listing: "Product description for a listing",
  custom: "Other document",
} as const;
export type OutputType = keyof typeof OUTPUT_TYPES;
