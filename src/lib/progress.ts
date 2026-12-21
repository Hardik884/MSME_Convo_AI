import type { ProblemStatus } from "@/lib/types";

/** The journey every enterprise goes through, shown on the team progress page. */
export const STAGES = ["Understanding", "Problems found", "Working on solutions", "Results recorded"] as const;

/** How far an enterprise has come: index into STAGES. */
export function stageOf(problems: { status: ProblemStatus }[], outcomes: number): number {
  if (outcomes > 0 || problems.some((p) => p.status === "resolved")) return 3;
  if (problems.some((p) => p.status === "solving")) return 2;
  if (problems.some((p) => p.status === "open" || p.status === "investigating")) return 1;
  return 0;
}
