/**
 * `KOKLO_LLM` (KO-016): `fake` serves the simulated AI (recorded answers, no key, no network) so anyone can run Koklo
 * without an AI account; unset or `providers`, AI calls go to the organization's own keys. The simulated AI is wired
 * by the development stack only, never by shipped code (ADR 0011).
 */
export const LLM_MODES = ["providers", "fake"] as const;
export type LlmMode = (typeof LLM_MODES)[number];

/** Reads `KOKLO_LLM` from the given environment; the fake is refused outside development and tests. */
export function llmModeOf(env: Readonly<Record<string, string | undefined>>): LlmMode {
  const value = env.KOKLO_LLM?.trim() || "providers";
  if (value !== "providers" && value !== "fake") {
    throw new Error(`KOKLO_LLM must be fake or providers, not ${value}.`);
  }
  const appEnv = env.APP_ENV ?? "development";
  if (
    value === "fake" &&
    (env.NODE_ENV === "production" || !["development", "test"].includes(appEnv))
  ) {
    throw new Error(`KOKLO_LLM=fake is only allowed in development (APP_ENV=${appEnv}).`);
  }
  return value;
}
