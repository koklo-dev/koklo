/**
 * The client's `Avancement` (KO-912, boards FinMarieAvancement*): how far the construction of the version she signed
 * is, in her words. The features, their groups and criteria are read from the Functional spec as she signed them
 * (`functional.signedSpec`), each one's readiness from the tickets that carry it; the steps' dates from what happened
 * (the idea published, the version handed to her, her signature) and from the sprints' end. Never a ticket, a person,
 * an agent, nor a feature's number.
 */
import { defineOperation, type OperationContext, z } from "@koklo/kit";
import { ticketsSprints, ticketsTickets } from "../db/tables.ts";
import { featureReadiness, groupReadiness, READINESS, stepsOf } from "../domain/progress.ts";
import { followedVersion } from "../domain/tickets.ts";

const Readiness = z.enum(READINESS);

export const ProgressOut = z.object({
  /** The version being built (`0.1.0`); null before she signed any. */
  version: z.string().nullable(),
  /** Its tickets were created: before, the app has nothing to follow. */
  brokenDown: z.boolean(),
  /** Where the project stands among the last three steps. */
  current: z.enum(["construction", "acceptance", "delivery"]),
  /**
   * The steps' dates: the idea published, the version handed to her, her signature (instants, null where unknown), the
   * construction's last day, the trials' first day and the going live's estimate (calendar dates, null before sprints).
   * Once her acceptance campaign is open, the trials' first and last days are the campaign's (`trialsEnd`, KO-1012).
   */
  steps: z.object({
    idea: z.string().nullable(),
    preparation: z.string().nullable(),
    validation: z.string().nullable(),
    construction: z.string().nullable(),
    trials: z.string().nullable(),
    trialsEnd: z.string().nullable(),
    live: z.string().nullable(),
  }),
  /** The version's features ready, out of all. */
  features: z.object({ ready: z.number().int(), total: z.number().int() }),
  groups: z.array(
    z.object({
      /** The group's folder, to name it in a page's address and in `functional.requestChange`. */
      id: z.string(),
      title: z.string(),
      description: z.string(),
      ready: z.number().int(),
      total: z.number().int(),
      state: Readiness,
      /** Its features in order: her words only, never their numbers. */
      features: z.array(
        z.object({
          title: z.string(),
          summary: z.string(),
          criteria: z.array(z.string()),
          state: Readiness,
        }),
      ),
    }),
  ),
  /** She may ask the team for a change (`functional.comment`), which goes to a later version. */
  canRequest: z.boolean(),
});
export type ProgressRead = z.infer<typeof ProgressOut>;

interface SignedSpec {
  readonly version: string | null;
  readonly groups: readonly {
    readonly id: string;
    readonly title: string;
    readonly description: string;
    readonly features: readonly {
      readonly id: string;
      readonly title: string;
      readonly summary: string;
      readonly criteria: readonly string[];
    }[];
  }[];
}

/** Where the project stands once the version is being built: its trials once in acceptance, live once delivered. */
const currentOf = (state: string): "construction" | "acceptance" | "delivery" =>
  state === "acceptance" ? "acceptance" : state === "delivered" ? "delivery" : "construction";

/** Her acceptance campaign's days, where the Acceptance module is on and a campaign is open (KO-1012). */
async function campaignDays(ctx: OperationContext, projectId: string) {
  try {
    const window = await ctx.call<{ campaign: { startsOn: string; endsOn: string } | null }>(
      "acceptance.clientWindow",
      { projectId },
    );
    return window.campaign;
  } catch {
    return null;
  }
}

/** When the idea was published, where the Idea is on and says so. */
async function ideaPublishedAt(ctx: OperationContext, projectId: string) {
  try {
    const idea = await ctx.call<{ published: { publishedAt: string } | null }>("idea.get", {
      projectId,
    });
    return idea.published?.publishedAt ?? null;
  } catch {
    return null;
  }
}

const NOTHING = {
  brokenDown: false,
  current: "construction" as const,
  steps: {
    idea: null,
    preparation: null,
    validation: null,
    construction: null,
    trials: null,
    trialsEnd: null,
    live: null,
  },
  features: { ready: 0, total: 0 },
  groups: [],
};

export const readProgress = defineOperation({
  id: "tickets.progress",
  summary:
    "What the client reads of the construction of the version she signed (KO-912, her `Avancement`): whether its tickets were created (brokenDown), where the project stands (construction, acceptance, delivery), the six steps' dates (the idea published, the version handed to her and her signature as instants; the construction's last day, the trials' first day and the going live's estimate, a week later, as calendar dates; once her acceptance campaign is open, the trials' first and last days are the campaign's), the features ready out of all, and each group of the version in order (folder, title, description, features ready out of all, readiness) with its features (title, summary, acceptance criteria's texts, readiness). A feature is `ready` when every ticket carrying it is done, `building` when one of them is started, else `coming`; a group is ready when all its features are, coming when none is started. `canRequest` says whether she may ask for a change (functional.requestChange, for a later version). Never a ticket, a person, an agent nor a feature's number. The client's only: the agency reads the Tickets app.",
  permission: "tickets.clientRead",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: ProgressOut,
  async run({ input, ctx }) {
    const versions = await ctx.spec.versions();
    const followed = followedVersion(
      versions.map((version) => ({
        ...version,
        state: version.state ?? (version.signed ? "validated" : "framing"),
      })),
      undefined,
    );
    const canRequest = await ctx.can("functional.comment");
    if (!followed) return { version: null, ...NOTHING, canRequest };
    // The tickets live in the project's space, which the client's own spaces do not include (KO-913): the query
    // names the organization and the project of the call, both checked by the platform before `run`.
    const db = ctx.db.unscoped();
    const where = {
      organizationId: ctx.organizationId,
      projectId: input.projectId,
      version: followed.number,
    };
    const tickets = await db.select(ticketsTickets, { where });
    if (tickets.length === 0) return { version: followed.number, ...NOTHING, canRequest };
    const [sprints, spec, idea, campaign] = await Promise.all([
      db.select(ticketsSprints, { where }),
      ctx.call<SignedSpec>("functional.signedSpec", {
        projectId: input.projectId,
        version: followed.number,
      }),
      ideaPublishedAt(ctx, input.projectId),
      followed.state === "acceptance" || followed.state === "delivered"
        ? campaignDays(ctx, input.projectId)
        : null,
    ]);
    const carrying = tickets.map((ticket) => ({
      featureIds: ticket.featureIds,
      state: ticket.state,
    }));
    const groups = spec.groups.map((group) => {
      const features = group.features.map((feature) => ({
        title: feature.title,
        summary: feature.summary,
        criteria: [...feature.criteria],
        state: featureReadiness(feature.id, carrying),
      }));
      const states = features.map((feature) => feature.state);
      return {
        id: group.id,
        title: group.title,
        description: group.description,
        ready: states.filter((state) => state === "ready").length,
        total: features.length,
        state: groupReadiness(states),
        features,
      };
    });
    return {
      version: followed.number,
      brokenDown: true,
      current: currentOf(followed.state),
      steps: stepsOf({
        ideaPublishedAt: idea,
        handedAt: followed.submitted?.at ?? null,
        signedAt: followed.signature?.at ?? null,
        sprints,
        campaign,
      }),
      features: {
        ready: groups.reduce((sum, group) => sum + group.ready, 0),
        total: groups.reduce((sum, group) => sum + group.total, 0),
      },
      groups,
      canRequest,
    };
  },
});
