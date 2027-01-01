import { describe, expect, it } from "vitest";
import { recommendationSchema } from "@menupulse/shared";
import { resolveRecommendation } from "../src/services/recommendation-policy.js";

const fixture = { title: "Test fixture", summary: "Synthetic evidence for a test", expectedImpact: { amount: 10, unit: "EUR_PER_WEEK", explanation: "Synthetic only" }, confidence: 0.4, evidence: [{label: "Example", value: "10"}, {label: "Another example", value: "20"}], risks: [], experiment: {hypothesis: "Synthetic test", durationDays: 7, primaryMetric: "conversion", guardrailMetric: "margin"} };
const fallback = recommendationSchema.parse(fixture);
const accepted = { ...fixture, title: "Repaired test" };
const validate = (input: unknown) => recommendationSchema.safeParse(input);

describe("provider output reliability", () => {
  for (const [name, outputs, provider, count] of [
    ["valid", [JSON.stringify(accepted)], "openai-compatible", 1],
    ["malformed then valid", ["{", JSON.stringify(accepted)], "openai-compatible", 2],
    ["schema-invalid then valid", ["{}", JSON.stringify(accepted)], "openai-compatible", 2],
    ["invalid twice", ["{}", "not JSON"], "fallback", 2],
    ["provider exception", [new Error("mock timeout")], "fallback", 1],
    ["repair exception", ["{}", new Error("mock 429")], "fallback", 2],
    ["mixed prose", ["hello " + JSON.stringify(accepted), "invalid"], "fallback", 2]
  ] as const) {
    it(name, async () => {
      let calls = 0;
      const result = await resolveRecommendation(async (repair) => {
        if (calls === 1) expect(repair).toContain("previous response was invalid");
        const response = outputs[calls++];
        if (response instanceof Error) throw response;
        return response as string;
      }, validate, fallback);
      expect(calls).toBe(count);
      expect(result.provider).toBe(provider);
      expect(result.recommendation.title).toBe(provider === "fallback" ? fallback.title : accepted.title);
    });
  }
});
