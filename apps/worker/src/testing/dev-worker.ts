import { llmModeOf } from "@koklo/llm";
import { KOKLO_PROPOSAL_ANSWERS, SimulatedLlm } from "@koklo/llm/testing";
import { startWorker } from "../worker.ts";

/**
 * The worker of the development and journey stacks: the shipped one, plus the simulated AI when `KOKLO_LLM=fake`. It
 * lives under `src/testing/` because it wires a fake, which shipped code never imports (ADR 0011), like the API's
 * `testing/dev-stack.ts`.
 */
await startWorker(
  llmModeOf(process.env) === "fake" ? { llm: new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS) } : {},
);
