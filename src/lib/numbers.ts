import type { MonthlyNumbers } from "./types";

// Monthly numbers: a simple log the AI can read for trends.

export const NUMBER_FIELDS = {
  sales: "Sales (₹)",
  material_cost: "Raw material & packaging (₹)",
  other_costs: "Other costs (₹)",
  units_made: "Units made",
  units_sold: "Units sold",
  loan_repayment: "Loan repayment (₹)",
} as const;
export type NumberField = keyof typeof NUMBER_FIELDS;

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** Profit = sales − material − other costs, when sales and at least one cost are known. */
export function profit(r: MonthlyNumbers): number | null {
  if (r.sales == null || (r.material_cost == null && r.other_costs == null)) return null;
  return Number(r.sales) - Number(r.material_cost ?? 0) - Number(r.other_costs ?? 0);
}

export function margin(r: MonthlyNumbers): number | null {
  const p = profit(r);
  return p == null || !r.sales ? null : (p / Number(r.sales)) * 100;
}

function change(now: number | null, before: number | null): string {
  if (now == null || before == null || before === 0) return "";
  const pct = ((now - before) / Math.abs(before)) * 100;
  return ` (${pct >= 0 ? "+" : ""}${pct.toFixed(0)}% vs previous month)`;
}

/** Last months as text with profit, margin and simple trends, newest first. */
export function numbersToText(rows: MonthlyNumbers[], max = 12): string {
  if (!rows.length) return "(not recorded yet)";
  const sorted = [...rows].sort((a, b) => b.month.localeCompare(a.month)).slice(0, max);
  const lines = sorted.map((r, i) => {
    const prev = sorted[i + 1];
    const parts: string[] = [];
    if (r.sales != null) parts.push(`sales ${inr(Number(r.sales))}${change(Number(r.sales), prev?.sales != null ? Number(prev.sales) : null)}`);
    if (r.material_cost != null) parts.push(`material ${inr(Number(r.material_cost))}`);
    if (r.other_costs != null) parts.push(`other costs ${inr(Number(r.other_costs))}`);
    const p = profit(r);
    const m = margin(r);
    if (p != null) parts.push(`profit ${inr(p)}${m != null ? ` (margin ${m.toFixed(0)}%)` : ""}`);
    if (r.units_made != null) parts.push(`made ${Number(r.units_made)} units`);
    if (r.units_sold != null) parts.push(`sold ${Number(r.units_sold)} units`);
    if (r.loan_repayment != null) parts.push(`loan repayment ${inr(Number(r.loan_repayment))}`);
    if (r.notes) parts.push(`note: ${r.notes}`);
    return `- ${monthLabel(r.month)}: ${parts.join(", ") || "no numbers"}`;
  });
  const withSales = sorted.filter((r) => r.sales != null);
  if (withSales.length >= 3) {
    const avg = withSales.reduce((s, r) => s + Number(r.sales), 0) / withSales.length;
    lines.push(`Average monthly sales over ${withSales.length} months: ${inr(avg)}`);
  }
  return lines.join("\n");
}
