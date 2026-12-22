import { describe, expect, it } from "vitest";
import { evaluate, fillCalculations, fillStreamingCalculations, formatNumber } from "@/lib/calc";

describe("evaluate", () => {
  it("does arithmetic in the right order", () => {
    expect(evaluate("200 * 30 - 1,500")).toBe(4500);
    expect(evaluate("(155 - 200) / 200 * 100")).toBe(-22.5);
    expect(evaluate("2 ^ 3 ^ 2")).toBe(512);
    expect(evaluate("-(4 + 6) * 2")).toBe(-20);
    expect(evaluate("1,20,000 / 12")).toBe(10000);
  });
  it("works out loan instalments and rounding", () => {
    expect(Math.round(evaluate("emi(1,00,000, 12, 12)"))).toBe(8885);
    expect(evaluate("emi(12000, 0, 12)")).toBe(1000);
    expect(evaluate("round(2/3, 2)")).toBe(0.67);
    expect(evaluate("max(3, 9, 4) - min(2, 5)")).toBe(7);
  });
  it("refuses anything that is not a calculation", () => {
    for (const bad of ["", "2 +", "alert(1)", "₹200 * 3", "1 / 0", "(1 + 2", "2 3"]) expect(() => evaluate(bad)).toThrow();
  });
});

describe("filling calculations into text", () => {
  it("replaces each calculation with an Indian-format number", () => {
    expect(fillCalculations("Monthly cost: ₹{{= 200*30 }} and margin {{=round((250-180)/250*100, 1)}}%")).toBe(
      "Monthly cost: ₹6,000 and margin 28%",
    );
    expect(formatNumber(1234567.891)).toBe("12,34,567.89");
  });
  it("marks a broken calculation instead of guessing", () => {
    expect(fillCalculations("Total {{= 2 + }}")).toBe("Total [check: 2 +]");
  });
  it("hides a calculation while it is still streaming in", () => {
    expect(fillStreamingCalculations("Cost ₹{{= 200*3")).toBe("Cost ₹");
    expect(fillStreamingCalculations("Cost ₹{")).toBe("Cost ₹");
    expect(fillStreamingCalculations("Cost ₹{{= 200*3}} ok")).toBe("Cost ₹600 ok");
  });
});
