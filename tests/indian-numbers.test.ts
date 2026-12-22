import { describe, expect, it } from "vitest";
import { annotateAmounts } from "@/lib/indian-numbers";

describe("annotateAmounts", () => {
  it("adds the exact number after spoken amounts", () => {
    const cases: [string, string][] = [
      ["Sales are 2 lakh a month", "Sales are 2 lakh (= 200000) a month"],
      ["loan of 2.5 lakhs", "loan of 2.5 lakhs (= 250000)"],
      ["kharcha dedh lakh hai", "kharcha dedh lakh (= 150000) hai"],
      ["saadhe 3 lakh ka order", "saadhe 3 lakh (= 350000) ka order"],
      ["rent 20k", "rent 20k (= 20000)"],
      ["turnover 1.2 cr", "turnover 1.2 cr (= 12000000)"],
      ["soap base dedh sau rupaye kilo", "soap base dedh sau (= 150) rupaye kilo"],
      ["paune 2 lakh", "paune 2 lakh (= 175000)"],
      ["sava lakh", "sava lakh"], // "sava" alone is not handled; left as is
      ["बिक्री 2 लाख है", "बिक्री 2 लाख (= 200000) है"],
      ["साढ़े ३ हज़ार", "साढ़े ३ हज़ार (= 3500)"],
      ["मासिक खर्च दीड लाख आहे", "मासिक खर्च दीड लाख (= 150000) आहे"],
      ["अडीच हजार", "अडीच हजार (= 2500)"],
    ];
    for (const [input, expected] of cases) expect(annotateAmounts(input), input).toBe(expected);
  });

  it("leaves other text alone and does not annotate twice", () => {
    for (const s of ["She sells 40 bars a week", "20 kg at ₹200", "I know 20 people", "the k-pop shop", "2 lakh (= 200000)"])
      expect(annotateAmounts(s), s).toBe(s);
  });
});
