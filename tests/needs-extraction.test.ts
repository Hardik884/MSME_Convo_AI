import { describe, expect, it } from "vitest";
import { needsExtraction } from "@/lib/ai/needs-extraction";

describe("needsExtraction", () => {
  it("skips plain questions, requests and short replies", () => {
    for (const m of [
      "What should she do about pricing?",
      "Write a WhatsApp message to her supplier asking for a better rate",
      "how can she get more buyers",
      "Explain the PMEGP scheme. Is she eligible?",
      "kya usko loan mil sakta hai?",
      "उसे लोन कैसे मिलेगा?",
      "किती खर्च येईल?",
      "Thanks!",
      "ok",
    ])
      expect(needsExtraction(m), m).toBe(false);
  });
  it("saves notes when the message tells us something", () => {
    for (const m of [
      "She pays ₹200/kg for soap base",
      "Spoke to Sunita today. She sells at the weekly market.",
      "No, she sells only at the market.",
      "Has a small shop near the station",
      "What should she charge? She sells 40 bars a week.",
      "उसके पास दो कारीगर हैं",
      "Usne naya supplier dhoond liya, sasta hai",
      "Her husband helps on weekends. What else can she do?",
    ])
      expect(needsExtraction(m), m).toBe(true);
  });
});
