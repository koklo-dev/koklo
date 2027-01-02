import { Conflict, defineOperation, Invalid, type OperationContext, z } from "@koklo/kit";
import { calendarDateIn } from "@koklo/kit/time";
import {
  acceptanceCampaigns,
  acceptanceProposals,
  acceptanceScenarios,
  acceptanceTrials,
} from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import { COMMIT_PATTERN, REPOSITORY_PATTERN, scenariosOf } from "../domain/proposal.ts";
import { message } from "../messages.ts";
import { VersionNumber } from "./overview.ts";
import {
  actorId,
  nextCampaignNumber,
  refuseNotBuilt,
  refuseOpen,
  signedGroups,
  signedVersion,
  waitingProposal,
} from "./shared.ts";
import { queueVersionCheck } from "./version-check.ts";

/** The test environment Marie tries the version on: its name, its address and the note she reads on it. */
export const EnvironmentIn = z.object({
  name: z.string().trim().min(1).max(80),
  url: z
    .string()
    .trim()
    .max(300)
    .pipe(z.url({ protocol: /^https?$/ })),
  note: z.string().trim().max(300).default(""),
});

/** The client's people told the version is ready to try: in their bell, and by email when their address is known. */
async function tellClient(
  ctx: OperationContext,
  projectId: string,
  told: { readonly version: string; readonly trials: number; readonly minutes: number },
): Promise<number> {
  const params = { version: told.version, trials: told.trials, minutes: told.minutes };
  const notified = await ctx.people.notify({
    to: { holding: "acceptance.clientTry" },
    app: "acceptance",
    message: message("acceptance.notice.ready", params),
    detail: message("acceptance.notice.readyDetail", params),
  });
  try {
    const { clients } = await ctx.call<{
      clients: { email: string; state: string; role: string | null }[];
    }>("projects.people", { projectId });
    for (const client of clients) {
      if (client.state !== "joined" || client.role === "business") continue;
      await ctx.mail.send({
        to: { email: client.email },
        organizationId: ctx.organizationId,
        content: {
          template: "notice",
          subject: message("acceptance.mail.readySubject", params),
          body: message("acceptance.mail.readyBody", params),
        },
      });
    }
  } catch {
    // Someone who may not read the project's people (a local agent with fewer rights): her bell tells her.
  }
  return notified;
}

export const openCampaign = defineOperation({
  id: "acceptance.open",
  summary:
    "Opens the acceptance campaign Koklo proposed for the built version the app follows (KO-1002; `versionId` names it, such as 0.1.0), in one go: the campaign (R-1, then R-2…) on the test environment given (name, address, the note the client reads on it), the repository (owner/name) and the commit tried (7 to 40 hexadecimal characters), from today to `endsOn` (a calendar date, a week by default on the screen); its scenarios, one per criterion of the signed version; the proposal's trials, which the client gets in her Vos essais. The version moves to acceptance (versions.markAcceptance), so Versions and the badge say \"en recette\", and the client is told (bell and email): it cannot be taken back, so over MCP it waits for its person's confirmation in Koklo. Refused while a ticket of the version is not done (acceptance.error.notBuilt, naming how many), when the version is not in construction, when no proposal waits, and when a campaign is already open (acceptance.error.alreadyOpen, 409).",
  permission: "acceptance.manage",
  effect: "irreversible",
  input: z.object({
    projectId: z.uuid(),
    versionId: VersionNumber.optional(),
    environment: EnvironmentIn,
    repository: z.string().trim().regex(REPOSITORY_PATTERN),
    commit: z
      .string()
      .trim()
      .regex(COMMIT_PATTERN)
      .transform((value) => value.toLowerCase()),
    endsOn: z.iso.date(),
  }),
  output: z.object({
    campaign: z.string(),
    version: z.string(),
    commit: z.string(),
    scenarios: z.number().int(),
    trials: z.number().int(),
    notified: z.number().int(),
  }),
  async run({ input, ctx }) {
    const followed = await signedVersion(ctx, input.projectId, input.versionId);
    // Two people opening at once: one opens, the other is refused as already open.
    if (!(await ctx.db.tryLock(`acceptance.open:${input.projectId}`))) {
      throw new Conflict({
        key: "acceptance.error.alreadyOpen",
        params: { key: "R", version: followed.number },
      });
    }
    await refuseOpen(ctx, input.projectId, followed.number);
    if (followed.state !== "construction") {
      throw new Invalid({
        key: "acceptance.error.notInConstruction",
        params: { version: followed.number },
        message: `v${followed.number} is not being built: its campaign does not open.`,
      });
    }
    refuseNotBuilt(followed);
    const proposal = await waitingProposal(ctx, input.projectId, followed.number);
    if (!proposal) {
      throw new Invalid({
        key: "acceptance.error.noProposal",
        params: { version: followed.number },
        message: `No campaign is proposed for v${followed.number}: ask acceptance.proposeCampaign first.`,
      });
    }
    const startsOn = calendarDateIn(new Date(), ctx.timeZone);
    if (input.endsOn < startsOn) {
      throw new Invalid({ key: "acceptance.error.endsBefore", params: { date: startsOn } });
    }
    const groups = await signedGroups(ctx, input.projectId, followed.number);
    const number = await nextCampaignNumber(ctx, input.projectId);
    const campaign = await ctx.db.insert(acceptanceCampaigns, {
      projectId: input.projectId,
      version: followed.number,
      number,
      state: "open",
      environmentName: input.environment.name,
      environmentUrl: input.environment.url,
      environmentNote: input.environment.note,
      repository: input.repository,
      commit: input.commit,
      startsOn,
      endsOn: input.endsOn,
      groups: groups.map(({ id, title, description, features }) => ({
        id,
        title,
        description,
        features: features.map((feature) => ({ id: feature.id, title: feature.title })),
      })),
      openedBy: actorId(ctx),
      openedAt: new Date(),
    });
    const scenarios = scenariosOf(groups);
    for (const scenario of scenarios) {
      await ctx.db.insert(acceptanceScenarios, {
        projectId: input.projectId,
        campaignId: campaign.id,
        featureId: scenario.featureId,
        criterion: scenario.criterion,
        scenarioId: scenario.scenarioId,
        text: scenario.text,
        groupId: scenario.group,
      });
    }
    await ctx.db.update(acceptanceTrials, { proposalId: proposal.id }, { campaignId: campaign.id });
    await ctx.db.update(
      acceptanceProposals,
      { id: proposal.id },
      { openedAt: new Date(), campaignId: campaign.id },
    );
    const trials = await ctx.db.select(acceptanceTrials, { where: { campaignId: campaign.id } });
    await ctx.call("versions.markAcceptance", {
      projectId: input.projectId,
      version: followed.number,
    });
    // The commit tried shows `koklo/version` running on its pull request (KO-1011).
    await queueVersionCheck(ctx, input.projectId, input.repository, input.commit);
    const notified = await tellClient(ctx, input.projectId, {
      version: followed.number,
      trials: trials.length,
      minutes: trials.reduce((sum, trial) => sum + trial.minutes, 0),
    });
    await ctx.emit("acceptance.changed", {});
    return {
      campaign: campaignKey(number),
      version: followed.number,
      commit: input.commit,
      scenarios: scenarios.length,
      trials: trials.length,
      notified,
    };
  },
  log: ({ output }) =>
    message("acceptance.log.opened", {
      campaign: output.campaign,
      version: output.version,
      commit: output.commit.slice(0, 7),
    }),
});
