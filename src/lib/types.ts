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
  last_activity_at: string;
  created_at: string;
};

export type Suggestion = { label: string; prompt: string };

export type MessageMeta = {
  suggestions?: Suggestion[];
  kind?: "chat" | "problems" | "solutions" | "output" | "outcome" | "summary" | "error";
  problem_ids?: string[];
  output_id?: string;
  problem_id?: string;
};

export type Message = {
  id: string;
  enterprise_id: string;
  role: "user" | "assistant";
  content: string;
  metadata: MessageMeta;
  created_at: string;
};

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

/** sessionStorage key for the description a new enterprise was created with. */
export const FIRST_MESSAGE_KEY = (id: string) => `first-message:${id}`;
