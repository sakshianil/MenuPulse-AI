import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { recommendationSchema } from "@menupulse/shared";

const sdk = vi.hoisted(() => ({ create: vi.fn(), options: vi.fn() }));
vi.mock("openai", () => ({
  default: class MockOpenAI {
    chat = { completions: { create: sdk.create } };
    constructor(options: unknown) { sdk.options(options); }
  }
}));

let app: ReturnType<typeof import("../src/app.js")["buildApp"]>;
beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("DEMO_MODE", "false");
  vi.stubEnv("LLM_API_KEY", "synthetic-test-only");
  vi.stubEnv("LLM_BASE_URL", "http://127.0.0.1:1/v1");
  const { buildApp } = await import("../src/app.js");
  app = buildApp();
});
afterAll(async () => { await app?.close(); vi.unstubAllEnvs(); });
beforeEach(() => { sdk.create.mockReset(); sdk.options.mockClear(); });

const fixture = recommendationSchema.parse({
  title: "Synthetic provider recommendation",
  summary: "Fictional data for route-level verification.",
  expectedImpact: { amount: 10, unit: "EUR_PER_WEEK", explanation: "Synthetic only" },
  confidence: 0.4, evidence: [{ label: "Sample A", value: "10" }, { label: "Sample B", value: "20" }],
  risks: [], experiment: { hypothesis: "A fictional test", durationDays: 7, primaryMetric: "conversion", guardrailMetric: "margin" }
});
const completion = (content: string) => ({ choices: [{ message: { content } }] });
const ask = () => app.inject({ method: "POST", url: "/api/copilot", payload: { question: "What should a synthetic restaurant test?" } });

describe("copilot route with mocked SDK (never contacts a provider)", () => {
  it("repairs malformed output once and returns the validated result", async () => {
    sdk.create.mockResolvedValueOnce(completion("{")).mockResolvedValueOnce(completion(JSON.stringify(fixture)));
    const response = await ask();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ provider: "openai-compatible", recommendation: fixture });
    expect(sdk.create).toHaveBeenCalledTimes(2);
    expect(sdk.options).toHaveBeenCalledWith(expect.objectContaining({ maxRetries: 0 }));
  });
  it("labels repeated invalid output as a deterministic sample", async () => {
    sdk.create.mockResolvedValueOnce(completion("{}")).mockResolvedValueOnce(completion("not JSON"));
    const response = await ask();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ provider: "fallback", model: "deterministic-fixture" });
    expect(recommendationSchema.safeParse(response.json().recommendation).success).toBe(true);
    expect(sdk.create).toHaveBeenCalledTimes(2);
  });
  it("does not retry or expose provider error details", async () => {
    sdk.create.mockRejectedValueOnce(new Error("synthetic provider diagnostic"));
    const response = await ask();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ provider: "fallback", model: "deterministic-fixture" });
    expect(response.body).not.toContain("synthetic provider diagnostic");
    expect(sdk.create).toHaveBeenCalledTimes(1);
  });
});
