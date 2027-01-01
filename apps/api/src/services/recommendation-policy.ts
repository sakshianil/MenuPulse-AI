/** Bounded provider decision: one repair for invalid output, no provider retries. */
type ParseResult<T> = { success: true; data: T } | { success: false; error: unknown };
type Outcome<T> = { recommendation: T; provider: "openai-compatible" | "fallback" };

function parseCandidate<T>(raw: string, validate: (input: unknown) => ParseResult<T>): ParseResult<T> {
  try {
    const candidate = raw.match(/^\s*```(?:json)?\s*([\s\S]*?)```\s*$/i)?.[1] ?? raw;
    return validate(JSON.parse(candidate));
  } catch {
    return { success: false, error: "invalid_json" };
  }
}

export async function resolveRecommendation<T>(
  call: (repair?: string) => Promise<string>,
  validate: (input: unknown) => ParseResult<T>,
  fallback: T
): Promise<Outcome<T>> {
  try {
    const first = parseCandidate(await call(), validate);
    if (first.success) return { recommendation: first.data, provider: "openai-compatible" };
    const repaired = parseCandidate(await call("\nYour previous response was invalid. Return exactly one JSON object matching the required schema."), validate);
    if (repaired.success) return { recommendation: repaired.data, provider: "openai-compatible" };
  } catch {
    // No implicit retry of a provider/network failure, no provider error content returned.
  }
  return { recommendation: fallback, provider: "fallback" };
}
