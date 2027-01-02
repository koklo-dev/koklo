import { defineOperation, type OperationContext, type RowOf, z } from "@koklo/kit";
import { addCalendarDays, calendarDateIn } from "@koklo/kit/time";
import { acceptanceTrials } from "../db/tables.ts";
import { campaignKey } from "../domain/campaign.ts";
import {
  CAMPAIGN_DAYS,
  type EnvironmentFact,
  TRIAL_AUTHORS,
  testEnvironmentOf,
  trialKey,
} from "../domain/proposal.ts";
import { followedOf, latestCampaign, SIGNED_STATES, VersionNumber } from "./overview.ts";
import { nextCampaignNumber, signedGroups, waitingProposal } from "./shared.ts";

export const TrialOut = z.object({
  /** `E-01`. */
  key: z.string(),
  number: z.number().int(),
  group: z.object({ id: z.string(), title: z.string().nullable() }),
  features: z.array(z.string()),
  title: z.string(),
  steps: z.array(z.string()),
  expected: z.array(z.string()),
  minutes: z.number().int(),
  state: z.enum(["to_do", "works", "returned", "to_replay"]),
  namedBy: z.enum(TRIAL_AUTHORS),
});

export const ProposalOut = z.object({
  /** The version the app follows; null before the client signed any. */
  version: z.object({ number: z.string(), state: z.enum(SIGNED_STATES) }).nullable(),
  /** In construction with every ticket done: the campaign may be opened; else the tickets still open. */
  built: z.boolean(),
  openTickets: z.number().int(),
  /** The version's campaign already open or sent (`R-1`); null when none runs. */
  openCampaign: z.string().nullable(),
  /** The key the campaign will take (`R-1`). */
  nextKey: z.string(),
  /** The proposal waiting; null while Koklo proposed none (the window then asks acceptance.proposeCampaign). */
  proposal: z
    .object({
      id: z.uuid(),
      namedBy: z.enum(["koklo", "rules"]),
      createdAt: z.string(),
      scenarios: z.number().int(),
      groups: z.number().int(),
      trials: z.array(TrialOut),
    })
    .nullable(),
  /** The signed version's groups in order with their features: where a trial the team adds may go. */
  groups: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      features: z.array(z.object({ id: z.string(), title: z.string() })),
    }),
  ),
  /** What the opening form starts from: the test environment of the Technical deliverable, the repository, the days. */
  defaults: z.object({
    environment: z.object({ name: z.string(), url: z.string() }).nullable(),
    repository: z.string().nullable(),
    commit: z.string().nullable(),
    startsOn: z.string(),
    endsOn: z.string(),
  }),
  /** The client's first name (`Marie`); null when it is not known to the reader. */
  client: z.string().nullable(),
  /** Whether the person opens the campaign and edits its trials (`acceptance.manage`). */
  canManage: z.boolean(),
});
export type ProposalRead = z.infer<typeof ProposalOut>;

/** The test environment of the Technical deliverable for the version, if that module is on and lists one. */
async function environmentOf(ctx: OperationContext, projectId: string, version: string) {
  try {
    const listed = await ctx.call<{ items: EnvironmentFact[] }>("technical.items", {
      projectId,
      section: "environments",
      version,
    });
    return testEnvironmentOf(listed.items);
  } catch {
    // No Technical deliverable (module off, nothing written): the address is typed.
    return null;
  }
}

/** The project's repository (`owner/name`), as the agency reads it. */
async function repositoryOf(ctx: OperationContext, projectId: string) {
  try {
    const project = await ctx.call<{ repoOwner: string | null; repoName: string | null }>(
      "projects.get",
      { projectId },
    );
    return project.repoOwner && project.repoName
      ? `${project.repoOwner}/${project.repoName}`
      : null;
  } catch {
    return null;
  }
}

/** The client's first name, for the agency that may read the project's people; null otherwise. */
async function clientOf(ctx: OperationContext, projectId: string): Promise<string | null> {
  try {
    const { clients } = await ctx.call<{ clients: { name: string; role: string | null }[] }>(
      "projects.people",
      { projectId },
    );
    const client = clients.find((person) => person.role !== "business") ?? clients[0];
    return client?.name.trim().split(/\s+/)[0] || null;
  } catch {
    return null;
  }
}

export const readProposal = defineOperation({
  id: "acceptance.proposal",
  summary:
    "Gives the acceptance campaign Koklo proposed for the version the app follows (KO-1002; `versionId` names it, such as 0.1.0): whether the version is built (else its tickets still open), the campaign already open if any, the key the next campaign takes (R-1), the proposal waiting (null while none was proposed: acceptance.proposeCampaign makes one) with its scenarios (one per criterion), its groups and its trials in order (key E-01, group, features, title, steps, what should happen, minutes, state, who named it), and what the opening form starts from: the test environment of the Technical deliverable (its name and address, null when there is none: it is typed), the project's repository, the days (today and a week later, in the project's time zone). Also whether the person may open the campaign (acceptance.manage). The agency's.",
  permission: "acceptance.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), versionId: VersionNumber.optional() }),
  output: ProposalOut,
  async run({ input, ctx }) {
    const today = calendarDateIn(new Date(), ctx.timeZone);
    const [followed, canManage, repository, next, client] = await Promise.all([
      followedOf(ctx, input.projectId, input.versionId),
      ctx.can("acceptance.manage"),
      repositoryOf(ctx, input.projectId),
      nextCampaignNumber(ctx, input.projectId),
      clientOf(ctx, input.projectId),
    ]);
    const defaults = {
      environment: null,
      repository,
      commit: null,
      startsOn: today,
      endsOn: addCalendarDays(today, CAMPAIGN_DAYS - 1),
    };
    const base = { nextKey: campaignKey(next), client, canManage };
    if (!followed) {
      const none = { built: false, openTickets: 0, openCampaign: null, proposal: null, groups: [] };
      return { version: null, ...none, defaults, ...base };
    }
    const [campaign, proposal, environment, groups] = await Promise.all([
      latestCampaign(ctx, input.projectId, followed.number),
      waitingProposal(ctx, input.projectId, followed.number),
      environmentOf(ctx, input.projectId, followed.number),
      signedGroups(ctx, input.projectId, followed.number),
    ]);
    const running = campaign && (campaign.state === "open" || campaign.state === "sent");
    const trials = proposal
      ? await ctx.db.select(acceptanceTrials, {
          where: { proposalId: proposal.id },
          orderBy: [{ column: "number", direction: "asc" }],
        })
      : [];
    const titles = new Map(groups.map((group) => [group.id, group.title]));
    return {
      version: { number: followed.number, state: followed.state },
      built: followed.built,
      openTickets: followed.tickets.total - followed.tickets.done,
      openCampaign: running ? campaignKey(campaign.number) : null,
      proposal:
        proposal && !running
          ? {
              id: proposal.id,
              namedBy: proposal.namedBy === "koklo" ? ("koklo" as const) : ("rules" as const),
              createdAt: new Date(proposal.createdAt).toISOString(),
              scenarios: proposal.scenarios,
              groups: groups.length,
              trials: trials.map((trial) => trialRead(trial, titles)),
            }
          : null,
      groups: groups.map((group) => ({
        id: group.id,
        title: group.title,
        features: group.features.map((feature) => ({ id: feature.id, title: feature.title })),
      })),
      defaults: { ...defaults, environment },
      ...base,
    };
  },
});

/** A stored trial as the pages read it. */
export function trialRead(
  trial: RowOf<typeof acceptanceTrials>,
  titles: ReadonlyMap<string, string>,
) {
  return {
    key: trialKey(trial.number),
    number: trial.number,
    group: { id: trial.groupId, title: titles.get(trial.groupId) ?? null },
    features: [...trial.featureIds],
    title: trial.title,
    steps: [...trial.steps],
    expected: [...trial.expected],
    minutes: trial.minutes,
    state: trial.state as "to_do",
    namedBy: trial.namedBy as (typeof TRIAL_AUTHORS)[number],
  };
}
