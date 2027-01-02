import { Conflict, defineOperation, Invalid, NotFound, type OperationContext, z } from "@koklo/kit";
import { acceptanceTrials } from "../db/tables.ts";
import {
  DEFAULT_MINUTES,
  EXPECTED_MAX,
  LINE_MAX,
  MINUTES_MAX,
  STEPS_MAX,
  TITLE_MAX,
  trialKey,
  trialNumberOf,
} from "../domain/proposal.ts";
import { message } from "../messages.ts";
import { VersionNumber } from "./overview.ts";
import { currentTrials, signedGroups, signedVersion } from "./shared.ts";

const Line = z.string().trim().min(1).max(LINE_MAX);
const Title = z.string().trim().min(1).max(TITLE_MAX);
const Steps = z.array(Line).max(STEPS_MAX);
const Expected = z.array(Line).min(1).max(EXPECTED_MAX);
const Minutes = z.number().int().min(1).max(MINUTES_MAX);
export const TrialKey = z
  .string()
  .trim()
  .regex(/^e-?\d{1,3}$/i)
  .transform((key) => trialNumberOf(key) ?? 0);

const Target = z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() });

const TrialDone = z.object({ version: z.string(), trial: z.string() });

/** The trials the team edits now (the open campaign's, else the proposal's), refused when there are none. */
async function editable(ctx: OperationContext, projectId: string, asked?: string) {
  const followed = await signedVersion(ctx, projectId, asked);
  const current = await currentTrials(ctx, projectId, followed.number);
  if (!current) {
    throw new Invalid({
      key: "acceptance.error.noProposal",
      params: { version: followed.number },
      message: `No campaign is proposed or open for v${followed.number}.`,
    });
  }
  return { version: followed.number, ...current };
}

/** One trial of them by its number, refused when it is not one of them. */
function trialOf(trials: readonly { number: number }[], number: number) {
  const trial = trials.find((item) => item.number === number);
  if (!trial) {
    throw new NotFound({
      key: "acceptance.error.noTrial",
      params: { key: trialKey(number) },
      message: `No trial ${trialKey(number)} in this campaign.`,
    });
  }
  return trial;
}

/** A trial names a group of the signed version and only features of that group. */
async function checkPlace(
  ctx: OperationContext,
  projectId: string,
  version: string,
  group: string,
  features: readonly string[],
) {
  const groups = await signedGroups(ctx, projectId, version);
  const found = groups.find((item) => item.id === group);
  const own = new Set(found?.features.map((feature) => feature.id) ?? []);
  if (!found || features.length === 0 || features.some((id) => !own.has(id))) {
    throw new Invalid({
      key: "acceptance.error.trialPlace",
      params: { group },
      message: `A trial names a group of the signed version and features of that group only.`,
    });
  }
}

export const addTrial = defineOperation({
  id: "acceptance.addTrial",
  summary:
    "Adds a trial for the client to the campaign the team edits now (KO-1002): the open campaign's trials once it runs, else those of the proposal waiting. `group` is a group of the signed version (such as reservation) and `features` features of that group (F-016); its title (80 characters), at most four steps, one to four lines of what should happen, and its minutes (3 by default). It takes the next number (E-13). Refused when no campaign is proposed or open, and for a group or a feature the signed version does not hold.",
  permission: "acceptance.manage",
  effect: "write",
  input: Target.extend({
    group: z.string().trim().min(1).max(100),
    features: z.array(z.string().trim().max(20)).min(1).max(20),
    title: Title,
    steps: Steps.default([]),
    expected: Expected,
    minutes: Minutes.default(DEFAULT_MINUTES),
  }),
  output: TrialDone,
  async run({ input, ctx }) {
    const current = await editable(ctx, input.projectId, input.versionId);
    await checkPlace(ctx, input.projectId, current.version, input.group, input.features);
    const number = Math.max(0, ...current.trials.map((trial) => trial.number)) + 1;
    await ctx.db.insert(acceptanceTrials, {
      projectId: input.projectId,
      proposalId: current.proposalId,
      campaignId: current.campaign?.id ?? null,
      number,
      groupId: input.group,
      featureIds: [...new Set(input.features)],
      title: input.title,
      steps: input.steps,
      expected: input.expected,
      minutes: input.minutes,
      position: number - 1,
      namedBy: "team",
    });
    await ctx.emit("acceptance.changed", {});
    return { version: current.version, trial: trialKey(number) };
  },
  log: ({ output }) => message("acceptance.log.trialAdded", { trial: output.trial }),
});

export const editTrial = defineOperation({
  id: "acceptance.editTrial",
  summary:
    "Changes a trial of the campaign the team edits now (KO-1002; `trial` is its key, such as E-07): its title (80 characters), its steps (at most four), what should happen (one to four lines) or its minutes; what is left out stays. It is then the team's. Refused when no campaign is proposed or open, and for a trial it does not hold.",
  permission: "acceptance.manage",
  effect: "write",
  input: Target.extend({
    trial: TrialKey,
    title: Title.optional(),
    steps: Steps.optional(),
    expected: Expected.optional(),
    minutes: Minutes.optional(),
  }),
  output: TrialDone,
  async run({ input, ctx }) {
    const current = await editable(ctx, input.projectId, input.versionId);
    const trial = trialOf(current.trials, input.trial) as (typeof current.trials)[number];
    await ctx.db.update(
      acceptanceTrials,
      { id: trial.id },
      {
        ...(input.title === undefined ? {} : { title: input.title }),
        ...(input.steps === undefined ? {} : { steps: input.steps }),
        ...(input.expected === undefined ? {} : { expected: input.expected }),
        ...(input.minutes === undefined ? {} : { minutes: input.minutes }),
        namedBy: "team",
      },
    );
    await ctx.emit("acceptance.changed", {});
    return { version: current.version, trial: trialKey(trial.number) };
  },
  log: ({ output }) => message("acceptance.log.trialEdited", { trial: output.trial }),
});

export const removeTrial = defineOperation({
  id: "acceptance.removeTrial",
  summary:
    "Removes a trial from the campaign the team edits now (KO-1002; `trial` is its key, such as E-07). Refused when no campaign is proposed or open, for a trial it does not hold, and for a trial the client already played (acceptance.error.trialPlayed).",
  permission: "acceptance.manage",
  effect: "write",
  input: Target.extend({ trial: TrialKey }),
  output: TrialDone,
  async run({ input, ctx }) {
    const current = await editable(ctx, input.projectId, input.versionId);
    const trial = trialOf(current.trials, input.trial) as (typeof current.trials)[number];
    if (trial.state !== "to_do") {
      throw new Conflict({
        key: "acceptance.error.trialPlayed",
        params: { key: trialKey(trial.number) },
        message: `The client already played ${trialKey(trial.number)}: it stays.`,
      });
    }
    await ctx.db.delete(acceptanceTrials, { id: trial.id });
    await ctx.emit("acceptance.changed", {});
    return { version: current.version, trial: trialKey(trial.number) };
  },
  log: ({ output }) => message("acceptance.log.trialRemoved", { trial: output.trial }),
});
