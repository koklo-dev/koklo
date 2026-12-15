/**
 * Entry point of `pnpm --filter @koklo/llm test:real`: qualifies a real model on the four
 * uses. Refuses to start while a `KOKLO_LLM_REAL_*` variable is missing (never "skipped = green").
 * Calls the real provider and costs a few cents: never run in CI. Prints only the
 * verdict (neither key nor model output).
 */
import { AI_USAGES, llmCredential } from "@koklo/domain";
import { createSdkProvider, type QualificationContracts, runQualification } from "../src/index.ts";
import { missingRealEnv, realConfigOf } from "./real-env.ts";

const isObject = (value: unknown): boolean => typeof value === "object" && value !== null;

// Minimal contract (a JSON object): the wiring of each use's Zod schemas is done by the API.
const CONTRACTS = Object.fromEntries(
  AI_USAGES.map((usage) => [usage, { jsonSchema: { type: "object" }, accepts: isObject }]),
) as unknown as QualificationContracts;

const main = async (): Promise<number> => {
  const missing = missingRealEnv(process.env);
  if (missing.length > 0) {
    process.stderr.write(
      `test:real refusé : variables d'environnement manquantes ou invalides :\n${missing.map((name) => `  - ${name}`).join("\n")}\n` +
        "Voir docs/quality-and-operations.md (qualification manuelle des modèles).\n",
    );
    return 1;
  }
  const config = realConfigOf(process.env);
  const report = await runQualification({
    provider: createSdkProvider(config.provider),
    providerId: config.provider,
    model: config.model,
    credential: llmCredential(config.key),
    ...(config.baseUrl === undefined ? {} : { baseUrl: config.baseUrl }),
    contracts: CONTRACTS,
  });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  return AI_USAGES.every((usage) => report.usages[usage].qualified) ? 0 : 2;
};

process.exitCode = await main();
