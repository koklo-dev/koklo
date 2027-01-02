import {
  askKoklo,
  defineOperation,
  Invalid,
  isKitError,
  type OperationContext,
  z,
} from "@koklo/kit";
import { TRIALS_SCHEMA, trialsInstructions } from "../agent/instructions.ts";
import { acceptanceProposals, acceptanceTrials } from "../db/tables.ts";
import {
  type GivenTrial,
  type ProposedTrial,
  type SignedGroup,
  scenariosOf,
  TITLE_MAX,
  trialSources,
  trialsOf,
} from "../domain/proposal.ts";
import { message } from "../messages.ts";
import { VersionNumber } from "./overview.ts";
import { actorId, refuseNotBuilt, refuseOpen, signedGroups, signedVersion } from "./shared.ts";

/** How the trials were worded: by Koklo, by the rules (no AI), or by the rules because Koklo's model failed. */
const NAMINGS = ["koklo", "rules", "failed"] as const;
type Naming = (typeof NAMINGS)[number];

/** A trial as Koklo (or an agent) gives it, checked one by one afterwards. */
export const GivenTrialIn = z.object({
  group: z.string().max(100),
  features: z.array(z.string().max(20)).max(20),
  title: z.string().max(TITLE_MAX * 2),
  steps: z.array(z.string().max(400)).max(10).optional(),
  expected: z.array(z.string().max(400)).max(10),
  minutes: z.number().int().optional(),
});

const ModelTrials = z.object({ trials: z.array(GivenTrialIn).max(100) });

interface Prepared {
  readonly version: string;
  readonly scenarios: number;
  readonly trials: ProposedTrial[];
  readonly naming: Naming;
}

/** Koklo words the trials; without AI, or when its answer does not hold, the rules make them. */
async function wordTrials(
  ctx: OperationContext,
  groups: readonly SignedGroup[],
): Promise<{ trials: ProposedTrial[]; naming: Naming }> {
  let given: GivenTrial[] | null = null;
  let naming: Naming = "koklo";
  try {
    const outcome = await askKoklo(ctx, {
      module: "acceptance",
      instructions: trialsInstructions,
      schema: TRIALS_SCHEMA,
      request: "",
      sources: trialSources(groups),
    });
    const parsed = outcome.status === "draft" ? ModelTrials.safeParse(outcome.output) : null;
    if (parsed?.success) given = parsed.data.trials;
    else naming = "failed";
  } catch (error) {
    const key = isKitError(error) ? error.messageKey : undefined;
    naming = key === "kit.error.agentUnavailable" ? "rules" : "failed";
    ctx.log.warn("acceptance.proposeCampaign made the trials by the rules", { key });
  }
  const made = trialsOf(groups, given);
  return { trials: made.trials, naming: naming === "koklo" && !made.worded ? "failed" : naming };
}

export const proposeCampaign = defineOperation({
  id: "acceptance.proposeCampaign",
  summary:
    "Koklo proposes the acceptance campaign of the built version the app follows (KO-1002; `versionId` names it, such as 0.1.0): one scenario per acceptance criterion of the signed version (TS-016-1 for the first criterion of F-016), in the spec's order, and the client's trials, at most two per group, each with at most four steps and what should happen in her words. The scenarios are computed, so the same signed version gives the same ones. On the screen and over MCP, Koklo words the trials with the organization's AI; without AI or when the model fails, one trial per group is made from its first feature (`naming` says which). Koklo in its conversation (and a local agent that wants to) words them itself and passes `trials`. Replaces the proposal waiting, if any; nothing opens until acceptance.open. Refused before any version is signed, while a ticket of the version is not done, when a campaign is already open, and when the signed version has no criterion.",
  permission: "acceptance.manage",
  effect: "write",
  asksKoklo: true,
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    trials: z.array(GivenTrialIn).max(100).optional(),
  }),
  output: z.object({
    version: z.string(),
    scenarios: z.number().int(),
    trials: z.number().int(),
    naming: z.enum(NAMINGS),
  }),
  // Koklo's model runs here, before the write's transaction opens.
  async prepare({ input, ctx }): Promise<Prepared> {
    const followed = await signedVersion(ctx, input.projectId, input.versionId);
    refuseNotBuilt(followed);
    await refuseOpen(ctx, input.projectId, followed.number);
    const groups = await signedGroups(ctx, input.projectId, followed.number);
    const scenarios = scenariosOf(groups).length;
    if (scenarios === 0) {
      throw new Invalid({
        key: "acceptance.error.nothingToTry",
        params: { version: followed.number },
        message: `The signed v${followed.number} has no acceptance criterion to try.`,
      });
    }
    if (input.trials) {
      const made = trialsOf(groups, input.trials);
      return {
        version: followed.number,
        scenarios,
        trials: made.trials,
        naming: made.worded ? "koklo" : "rules",
      };
    }
    return { version: followed.number, scenarios, ...(await wordTrials(ctx, groups)) };
  },
  async run({ input, ctx, prepared }) {
    const { version, scenarios, trials, naming } = prepared as Prepared;
    // Read again in the write's transaction: someone may have opened the campaign while Koklo was writing.
    await refuseOpen(ctx, input.projectId, version);
    const older = await ctx.db.select(acceptanceProposals, {
      where: { projectId: input.projectId, version, openedAt: null },
    });
    if (older.length > 0) {
      await ctx.db.delete(acceptanceTrials, { proposalId: older.map((row) => row.id) });
      await ctx.db.delete(acceptanceProposals, { id: older.map((row) => row.id) });
    }
    const proposal = await ctx.db.insert(acceptanceProposals, {
      projectId: input.projectId,
      version,
      scenarios,
      namedBy: naming === "koklo" ? "koklo" : "rules",
      createdBy: actorId(ctx),
    });
    for (const [index, trial] of trials.entries()) {
      await ctx.db.insert(acceptanceTrials, {
        projectId: input.projectId,
        proposalId: proposal.id,
        number: index + 1,
        groupId: trial.group,
        featureIds: [...trial.features],
        title: trial.title,
        steps: [...trial.steps],
        expected: [...trial.expected],
        minutes: trial.minutes,
        position: index,
        namedBy: trial.namedBy,
      });
    }
    await ctx.emit("acceptance.changed", {});
    return { version, scenarios, trials: trials.length, naming };
  },
  log: ({ output }) =>
    message("acceptance.log.proposed", {
      version: output.version,
      scenarios: output.scenarios,
      trials: output.trials,
    }),
});
