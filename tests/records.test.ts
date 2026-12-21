import { stageOf } from "@/lib/progress";
import { describe, expect, it } from "vitest";
import { margin, numbersToText, profit } from "@/lib/numbers";
import { normalizeRegistrations, registrationsToText } from "@/lib/registrations";
import type { MonthlyNumbers } from "@/lib/types";

const row = (month: string, v: Partial<MonthlyNumbers>): MonthlyNumbers => ({
  id: month,
  enterprise_id: "e",
  month,
  sales: null,
  material_cost: null,
  other_costs: null,
  units_made: null,
  units_sold: null,
  loan_repayment: null,
  notes: null,
  ...v,
});

describe("monthly numbers", () => {
  it("computes profit and margin only when there is enough data", () => {
    expect(profit(row("2026-11-01", { sales: 50000, material_cost: 20000, other_costs: 10000 }))).toBe(20000);
    expect(margin(row("2026-11-01", { sales: 50000, material_cost: 20000, other_costs: 10000 }))).toBe(40);
    expect(profit(row("2026-11-01", { sales: 50000 }))).toBeNull();
  });

  it("describes months newest first with change and average", () => {
    const text = numbersToText([
      row("2026-09-01", { sales: 40000 }),
      row("2026-11-01", { sales: 60000, material_cost: 30000, notes: "Diwali orders" }),
      row("2026-10-01", { sales: 50000 }),
    ]);
    const lines = text.split("\n");
    expect(lines[0]).toContain("Nov 2026");
    expect(lines[0]).toContain("sales ₹60,000 (+20% vs previous month)");
    expect(lines[0]).toContain("profit ₹30,000 (margin 50%)");
    expect(lines[0]).toContain("note: Diwali orders");
    expect(lines[2]).toContain("Sept 2026".slice(0, 3));
    expect(lines.at(-1)).toBe("Average monthly sales over 3 months: ₹50,000");
  });

  it("says when nothing is recorded", () => {
    expect(numbersToText([])).toBe("(not recorded yet)");
  });
});

describe("registrations", () => {
  it("keeps only known items and valid statuses", () => {
    const r = normalizeRegistrations({ udyam: { status: "yes" }, gst: { status: "maybe" }, aadhaar: { status: "yes" } });
    expect(r).toEqual({ udyam: { status: "yes" } });
  });

  it("writes known items for the briefing, skipping unknown ones", () => {
    const text = registrationsToText({ udyam: { status: "yes" }, gst: { status: "no", note: "turnover below limit" }, fssai: { status: "unknown" } });
    expect(text).toBe("- Udyam registration: Yes\n- GST registration: No (turnover below limit)");
    expect(registrationsToText(null)).toBe("(not recorded yet)");
  });
});

describe("team progress stage", () => {
  it("moves from understanding to results", () => {
    expect(stageOf([], 0)).toBe(0);
    expect(stageOf([{ status: "suggested" }], 0)).toBe(0);
    expect(stageOf([{ status: "open" }], 0)).toBe(1);
    expect(stageOf([{ status: "open" }, { status: "solving" }], 0)).toBe(2);
    expect(stageOf([{ status: "resolved" }, { status: "open" }], 0)).toBe(3);
    expect(stageOf([], 1)).toBe(3);
  });
});
