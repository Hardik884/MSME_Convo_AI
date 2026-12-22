// Row shapes of the database tables (see supabase/migrations).

export type Enterprise = {
  id: string;
  org_id: string;
  name: string;
  contact_person: string | null;
  location: string | null;
  sector: string | null;
  description: string | null;
  status: string;
  profile: unknown;
  registrations: unknown;
  /** Summary of older chat messages, kept up to date by the AI (see memory.ts). */
  chat_summary?: string | null;
  chat_summary_until?: string | null;
  last_activity_at: string;
  created_at: string;
};

export type Suggestion = { label: string; prompt: string };

/** Something the AI was given and can cite in a reply as [S3]. */
export type Source = { id: string; kind: SourceKind; label: string; text: string };
export type SourceKind = "profile" | "numbers" | "fact" | "document" | "library" | "similar" | "outcome";

export type MessageMeta = {
  suggestions?: Suggestion[];
  /** The sources a chat reply cites. */
  sources?: Source[];
  kind?: "chat" | "problems" | "solutions" | "output" | "outcome" | "summary" | "document" | "error";
  problem_ids?: string[];
  output_id?: string;
  problem_id?: string;
  document_id?: string;
};

export type Message = {
  id: string;
  enterprise_id: string;
  role: "user" | "assistant";
  content: string;
  metadata: MessageMeta;
  /** Who wrote it (for AI replies: who asked). Empty for messages from before sign-in. */
  created_by: string | null;
  created_at: string;
};

export type Member = { user_id: string; role: "owner" | "admin" | "member"; name: string | null; email: string | null };

export type Fact = {
  id: string;
  enterprise_id: string;
  section: string;
  statement: string;
  value: string | null;
  unit: string | null;
  source_message_id: string | null;
  confidence: number;
  created_at: string;
};

export type Proposal = {
  id: string;
  enterprise_id: string;
  section: string;
  field: string;
  old_value: string | null;
  new_value: string;
  reason: string | null;
  source_message_id: string | null;
  status: "pending" | "accepted" | "rejected";
  created_at: string;
};

export type ProblemStatus = "suggested" | "open" | "investigating" | "solving" | "resolved" | "dropped";

export type Problem = {
  id: string;
  enterprise_id: string;
  title: string;
  description: string | null;
  evidence_fact_ids: string[];
  severity: number;
  priority: number;
  status: ProblemStatus;
  created_at: string;
};

export type Solution = {
  id: string;
  problem_id: string;
  title: string;
  description: string | null;
  pros: string | null;
  cons: string | null;
  est_cost: string | null;
  effort: string | null;
  impact: string | null;
  sources: { title: string; url: string }[];
  status: "proposed" | "chosen" | "rejected";
  created_at: string;
};

export type Output = {
  id: string;
  enterprise_id: string;
  solution_id: string | null;
  type: string;
  title: string;
  content: string;
  edited: boolean;
  created_at: string;
};

export type Outcome = {
  id: string;
  enterprise_id: string;
  problem_id: string | null;
  solution_id: string | null;
  what_happened: string;
  result: "worked" | "partly" | "failed" | "unknown";
  learnings: string | null;
  created_at: string;
};

export type DocumentRow = {
  id: string;
  org_id: string;
  /** null for team library documents */
  enterprise_id: string | null;
  category: string | null;
  name: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string | null;
  source_url: string | null;
  status: "processing" | "ready" | "failed";
  doc_type: string | null;
  summary: string | null;
  error: string | null;
  chunk_count: number;
  created_at: string;
};

export type MonthlyNumbers = {
  id: string;
  enterprise_id: string;
  /** first day of the month, YYYY-MM-01 */
  month: string;
  sales: number | null;
  material_cost: number | null;
  other_costs: number | null;
  units_made: number | null;
  units_sold: number | null;
  loan_repayment: number | null;
  notes: string | null;
};

export type Feedback = {
  id: string;
  message_id: string | null;
  output_id: string | null;
  rating: 1 | -1;
  comment: string | null;
};

/** sessionStorage key for the description a new enterprise was created with. */
export const FIRST_MESSAGE_KEY = (id: string) => `first-message:${id}`;
