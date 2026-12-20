import { llmModeOf } from "@koklo/llm";
import {
  KOKLO_PROPOSAL_ANSWERS,
  SimulatedLlm,
  simulatedConversationModel,
} from "@koklo/llm/testing";
import { loadDevEnv } from "../dev-env.ts";
import { startApi } from "../server.ts";

/**
 * The API of the development stack (`pnpm dev`, KO-016): the development settings (`dev.env`, `.env`), the shipped
 * API, plus the simulated AI when `KOKLO_LLM=fake`. It lives under `src/testing/` because it wires a fake, which
 * shipped code never imports (ADR 0011); the image starts `src/main.ts`.
 */
loadDevEnv();
await startApi(
  llmModeOf(process.env) === "fake"
    ? {
        llm: new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS),
        conversationModel: simulatedConversationModel,
      }
    : {},
);
