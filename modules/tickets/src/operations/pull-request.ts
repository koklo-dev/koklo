/**
 * A ticket's pull request and its checks (KO-907, board FinTicketsPR): the team sees in one place whether it can be
 * merged, and Koklo guarantees no agent merges it. The pull request is found by its head branch (`tk-110-…`) or its
 * title (`(TK-110)`) through GitHub's webhooks (`applyGithubEvent`, which the API's `/webhooks/github` hands the
 * normalized events to), or reported by the agent (`tickets.linkPullRequest`). Koklo runs the five checks and never
 * merges: no operation here or anywhere in the module asks GitHub to, a person merges on GitHub.
 */
import {
  Conflict,
  defineOperation,
  type MessageRef,
  type OperationContext,
  type RowOf,
  reportedTest,
  z,
} from "@koklo/kit";
import {
  ticketsPullRequests,
  ticketsSessionSteps,
  ticketsSessions,
  ticketsTickets,
} from "../db/tables.ts";
import { changedPlaces, moveTicket, stateOf } from "../domain/board.ts";
import {
  CHECK_IDS,
  CHECK_STATES,
  type CheckResult,
  type Checks,
  checksOf,
  isBlocking,
  NO_FACTS,
  PULL_REQUEST_STATES,
  type PullRequestFacts,
  type PullRequestState,
  placeAfter,
  REPORT_TESTS_MAX,
  type REVIEW_STATES,
  reportOf,
  ticketOfPullRequest,
  versionCheck,
  withReview,
} from "../domain/checks.ts";
import { type StepSource, ticketOfBranch } from "../domain/session.ts";
import { branchOf, pullRequestSuffix, scenarioTag } from "../domain/ticket.ts";
import { type TicketState, ticketKey } from "../domain/tickets.ts";
import { message } from "../messages.ts";
import { changed, defectMoved, TicketKey, ticketOf } from "./board.ts";
import { latestPullRequests } from "./pull-request-rows.ts";
import { sayScreen } from "./screen-rows.ts";
import { addStep, agentTokenOf } from "./session.ts";

type TicketRow = RowOf<typeof ticketsTickets>;
type PullRow = RowOf<typeof ticketsPullRequests>;

/** `acme/portail`: a GitHub repository's full name. */
const Repository = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/);
const Sha = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i);
const Branch = z.string().trim().min(1).max(255);

/** The roles that may review a ticket's pull request: those holding `tickets.manage` in the agency. */
const REVIEWER_ROLES = new Set(["owner", "admin", "dev"]);

/** A ticket's scenario tags, one per feature it carries (`@TS-016`). */
const tagsOf = (ticket: TicketRow) => ticket.featureIds.map(scenarioTag);

/** `https://github.com/acme/portail/pull/42`. */
export const pullRequestUrl = (repository: string, number: number) =>
  `https://github.com/${repository}/pull/${number}`;

/**
 * The version check, from what Versions says of the ticket's version (signed, its tag set); null where it cannot be
 * read, so the stored check stays as it was.
 */
async function versionStanding(
  ctx: OperationContext,
  projectId: string,
  version: string,
): Promise<CheckResult | null> {
  const page = await ctx
    .call<{
      signature: { tag: { name: string; state: string } | null } | null;
    }>("versions.get", { projectId, version })
    .catch(() => null);
  if (!page) return null;
  const tag = page.signature?.tag ?? null;
  return versionCheck({
    version,
    signed: page.signature !== null,
    tag: tag ? { name: tag.name, set: tag.state === "set" } : null,
  });
}

/** The project's ticket by its number, or nothing (GitHub may speak of a ticket this project does not have). */
async function findTicket(ctx: OperationContext, projectId: string, number: number | null) {
  if (number === null) return undefined;
  const [ticket] = await ctx.db.select(ticketsTickets, { where: { projectId, number }, limit: 1 });
  return ticket;
}

/** Puts a ticket in another column of its sprint, at its end, and dates it when it enters `Terminé`. */
async function placeTicket(ctx: OperationContext, ticket: TicketRow, to: TicketState) {
  const from = ticket.state;
  const where = { projectId: ticket.projectId, version: ticket.version };
  const board = (await ctx.db.select(ticketsTickets, { where })).map((row) => ({
    ...row,
    state: stateOf(row.state),
  }));
  const after = moveTicket(board, ticket.number, { state: to });
  for (const row of changedPlaces(board, after)) {
    const doneAt =
      row.number === ticket.number ? { doneAt: to === "done" ? new Date() : null } : {};
    await ctx.db.update(
      ticketsTickets,
      { id: row.id },
      { state: row.state, sprint: row.sprint, position: row.position, ...doneAt },
    );
  }
  // A defect merged on GitHub closes its acceptance return as a move by hand does (KO-1007).
  await defectMoved(ctx, ticket, from, to);
}

const sameParams = (
  stored: Readonly<Record<string, string | number>> | null,
  params: Readonly<Record<string, unknown>> | undefined,
) => JSON.stringify(stored ?? {}) === JSON.stringify(params ?? {});

/**
 * Adds a step to the ticket's open session (the calling agent's, or the latest open), unless it already says the same
 * (the agent reported the pull request before GitHub did). Nothing without an open session.
 */
export async function noteStep(
  ctx: OperationContext,
  ticket: TicketRow,
  source: StepSource,
  said: MessageRef,
  agentToken: string | null = null,
) {
  const sessions = await ctx.db.select(ticketsSessions, {
    where: { ticketId: ticket.id, state: "working" },
    orderBy: [{ column: "startedAt", direction: "desc" }],
  });
  const session = agentToken
    ? sessions.find((row) => row.agentTokenId === agentToken)
    : sessions[0];
  if (!session) return;
  const steps = await ctx.db.select(ticketsSessionSteps, {
    where: { sessionId: session.id, messageKey: said.key },
  });
  if (steps.some((step) => sameParams(step.params, said.params))) return;
  await addStep(ctx, session, ticket.version, { source, message: said });
}

/** A pull request as GitHub or the agent describes it. */
interface PullFacts {
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  readonly headBranch: string;
  readonly base: string;
  readonly headSha: string | null;
  readonly state: PullRequestState;
}

/** Who opened it: an agent token and its person, a person, a GitHub login. */
interface Opener {
  readonly agentTokenId?: string | null;
  readonly personId?: string | null;
  readonly login?: string | null;
}

/**
 * Stores a ticket's pull request, new or changed, with its checks recomputed; moves the ticket when the pull request's
 * state changed (opened: `À relire`; merged: `Terminé`; closed: back to `En cours`) and notes the opening in the open
 * session. A new head commit drops what was said of the previous one (its report and check runs).
 */
async function recordPull(
  ctx: OperationContext,
  ticket: TicketRow,
  pull: PullFacts,
  opener: Opener,
  source: StepSource,
  version: CheckResult | null,
): Promise<PullRow> {
  const [existing] = await ctx.db.select(ticketsPullRequests, {
    where: { projectId: ticket.projectId, repository: pull.repository, number: pull.number },
    limit: 1,
  });
  if (existing && existing.ticketId !== ticket.id) {
    throw new Conflict({
      key: "tickets.error.pullRequestElsewhere",
      params: { number: pull.number },
      message: `Pull request #${pull.number} belongs to another ticket.`,
    });
  }
  const before = existing?.state ?? null;
  let facts: PullRequestFacts = existing?.facts ?? NO_FACTS;
  if (existing && pull.headSha && existing.headSha && existing.headSha !== pull.headSha) {
    facts = { ...facts, report: null, runs: {}, screen: null };
  }
  const checks = checksOf(
    facts,
    tagsOf(ticket),
    version ?? existing?.checks.version ?? versionCheck(null),
  );
  const values = {
    title: pull.title,
    headBranch: pull.headBranch,
    base: pull.base,
    headSha: pull.headSha ?? existing?.headSha ?? null,
    state: pull.state,
    checks,
    facts,
    ...(pull.state === "merged" && !existing?.mergedAt ? { mergedAt: new Date() } : {}),
  };
  const row = existing
    ? ((await ctx.db.update(ticketsPullRequests, { id: existing.id }, values))[0] ?? {
        ...existing,
        ...values,
      })
    : await ctx.db.insert(ticketsPullRequests, {
        projectId: ticket.projectId,
        ticketId: ticket.id,
        repository: pull.repository,
        number: pull.number,
        agentTokenId: opener.agentTokenId ?? null,
        personId: opener.personId ?? null,
        login: opener.login ?? null,
        openedAt: new Date(),
        ...values,
      });
  if (before !== pull.state) {
    const to = placeAfter(stateOf(ticket.state), pull.state);
    if (to) await placeTicket(ctx, ticket, to);
  }
  if (pull.state === "open" && before !== "open") {
    await noteStep(
      ctx,
      ticket,
      source,
      { key: "tickets.step.pullRequest", params: { number: pull.number } },
      source === "agent" ? (opener.agentTokenId ?? null) : null,
    );
  }
  await changed(ctx, ticket.version, 1);
  return row;
}

/** Stores new facts on a pull request and its checks recomputed from them. */
export async function refreshFacts(
  ctx: OperationContext,
  row: PullRow,
  ticket: TicketRow,
  facts: PullRequestFacts,
  version: CheckResult | null = null,
) {
  const checks = checksOf(facts, tagsOf(ticket), version ?? row.checks.version);
  const [updated] = await ctx.db.update(ticketsPullRequests, { id: row.id }, { facts, checks });
  await changed(ctx, ticket.version, 1);
  return updated ?? { ...row, facts, checks };
}

/** What GitHub said, as the API hands it to the module once normalized (the contract's webhooks, KO-907). */
export type GithubEvent =
  | {
      readonly kind: "pull_request";
      readonly repository: string;
      readonly pullRequest: {
        readonly number: number;
        readonly title: string;
        readonly headBranch: string;
        readonly headSha: string;
        readonly base: string;
        readonly state: "open" | "closed";
        readonly merged: boolean;
        readonly author: { readonly login: string; readonly bot: boolean } | null;
      };
    }
  | {
      readonly kind: "review";
      readonly repository: string;
      readonly pullRequest: { readonly number: number };
      readonly review: {
        readonly state: (typeof REVIEW_STATES)[number];
        readonly reviewer: { readonly login: string; readonly bot: boolean };
      };
    }
  | {
      readonly kind: "check";
      readonly repository: string;
      readonly check: {
        readonly name: string;
        readonly headSha: string;
        readonly status: string;
        readonly conclusion: string | null;
      };
      readonly pullRequests: readonly number[];
    }
  | {
      readonly kind: "push";
      readonly repository: string;
      readonly branch: string;
      readonly created: boolean;
      readonly deleted: boolean;
    };

/**
 * Applies what GitHub said to the project's tickets (KO-907), as the platform (no person): a pull request opened,
 * changed, merged or closed on a ticket's branch or title; a review; a check run of a pull request's head commit; a
 * ticket's branch pushed for the first time (`A créé la branche tk-110-acompte` in the open session). Returns the keys
 * of the tickets it changed. Idempotent: GitHub may deliver the same event twice. Without `link` (a repository that
 * is not the project's own), it only updates a pull request already linked with that repository.
 */
export function applyGithubEvent(
  ctx: OperationContext,
  projectId: string,
  event: GithubEvent,
  options: { readonly link?: boolean } = {},
): Promise<string[]> {
  const link = options.link ?? true;
  switch (event.kind) {
    case "push":
      return link ? onPush(ctx, projectId, event) : Promise.resolve([]);
    case "pull_request":
      return onPullRequest(ctx, projectId, event, link);
    case "review":
      return onReview(ctx, projectId, event);
    case "check":
      return onCheck(ctx, projectId, event);
  }
}

type EventOf<Kind extends GithubEvent["kind"]> = Extract<GithubEvent, { kind: Kind }>;

async function onPush(ctx: OperationContext, projectId: string, event: EventOf<"push">) {
  if (!event.created || event.deleted) return [];
  const ticket = await findTicket(ctx, projectId, ticketOfBranch(event.branch));
  if (!ticket) return [];
  await noteStep(ctx, ticket, "github", {
    key: "tickets.step.branch",
    params: { branch: event.branch },
  });
  return [ticketKey(ticket.number)];
}

async function onPullRequest(
  ctx: OperationContext,
  projectId: string,
  event: EventOf<"pull_request">,
  link: boolean,
) {
  const pull = event.pullRequest;
  const ticket = link
    ? await findTicket(ctx, projectId, ticketOfPullRequest(pull))
    : await linkedTicket(ctx, projectId, event.repository, pull.number);
  if (!ticket) return [];
  // The agent working on the ticket opened it, as far as Koklo can tell: its session is open.
  const [session] = await ctx.db.select(ticketsSessions, {
    where: { ticketId: ticket.id, state: "working" },
    orderBy: [{ column: "startedAt", direction: "desc" }],
    limit: 1,
  });
  const state: PullRequestState =
    pull.state === "open" ? "open" : pull.merged ? "merged" : "closed";
  const recorded = await recordPull(
    ctx,
    ticket,
    { ...pull, repository: event.repository, state },
    {
      agentTokenId: session?.agentTokenId ?? null,
      personId: session?.personId ?? null,
      login: pull.author?.login ?? null,
    },
    "github",
    null,
  ).catch((error: unknown) => {
    // A pull request already linked to another ticket stays with it: its title changed, not its ticket.
    if (error instanceof Conflict) return null;
    throw error;
  });
  return recorded ? [ticketKey(ticket.number)] : [];
}

async function onReview(ctx: OperationContext, projectId: string, event: EventOf<"review">) {
  const [row] = await ctx.db.select(ticketsPullRequests, {
    where: { projectId, repository: event.repository, number: event.pullRequest.number },
    limit: 1,
  });
  const ticket = row ? await ticketById(ctx, row.ticketId) : undefined;
  if (!row || !ticket) return [];
  const { reviewer, state } = event.review;
  await refreshFacts(ctx, row, ticket, {
    ...row.facts,
    reviews: withReview(row.facts.reviews, reviewer.login, { state, bot: reviewer.bot }),
  });
  return [ticketKey(ticket.number)];
}

/** A check run counts for the open pull requests whose head commit it ran on. */
async function onCheck(ctx: OperationContext, projectId: string, event: EventOf<"check">) {
  const rows = (
    await ctx.db.select(ticketsPullRequests, {
      where: { projectId, repository: event.repository, state: "open" },
    })
  ).filter(
    (row) =>
      row.headSha === event.check.headSha ||
      (row.headSha === null && event.pullRequests.includes(row.number)),
  );
  const keys: string[] = [];
  for (const row of rows) {
    const ticket = await ticketById(ctx, row.ticketId);
    if (!ticket) continue;
    const { name, status, conclusion } = event.check;
    await refreshFacts(ctx, row, ticket, {
      ...row.facts,
      runs: { ...row.facts.runs, [name]: { status, conclusion } },
    });
    keys.push(ticketKey(ticket.number));
  }
  return keys;
}

/** The ticket a pull request of the repository is already linked to in the project, if any. */
async function linkedTicket(
  ctx: OperationContext,
  projectId: string,
  repository: string,
  number: number,
) {
  const [row] = await ctx.db.select(ticketsPullRequests, {
    where: { projectId, repository, number },
    limit: 1,
  });
  return row ? ticketById(ctx, row.ticketId) : undefined;
}

async function ticketById(ctx: OperationContext, id: string) {
  const [ticket] = await ctx.db.select(ticketsTickets, { where: { id }, limit: 1 });
  return ticket;
}

const CheckOut = z.object({
  id: z.enum(CHECK_IDS),
  state: z.enum(CHECK_STATES),
  /** What it says, in the reader's language: `48 sur 48 passent`, `Awa ou Karim, sur GitHub`. */
  detail: z.string(),
});

export const PullRequestOut = z.object({
  key: z.string(),
  /** The conventions an agent follows so Koklo finds its pull request: the branch and how the title ends. */
  conventions: z.object({ branch: z.string(), titleSuffix: z.string() }),
  /** The ticket's open pull request, else its latest; null before any. */
  pullRequest: z
    .object({
      repository: z.string(),
      number: z.number().int(),
      title: z.string(),
      url: z.string(),
      headBranch: z.string(),
      base: z.string(),
      state: z.enum(PULL_REQUEST_STATES),
      openedAt: z.string(),
      mergedAt: z.string().nullable(),
      /** An agent (its person's name), a person, or a GitHub login when Koklo knows no more. */
      openedBy: z.object({
        kind: z.enum(["agent", "person", "github"]),
        name: z.string().nullable(),
        login: z.string().nullable(),
      }),
      checks: z.array(CheckOut),
      /** A check failed: the merge is blocked until it passes. */
      blocking: z.boolean(),
      /** When the checks were last recomputed (the last known ones when GitHub stays silent). */
      checkedAt: z.string(),
    })
    .nullable(),
});
export type PullRequestRead = z.infer<typeof PullRequestOut>;

/** The agency's people who may review (they hold `tickets.manage`), the pull request's own author left out. */
export async function reviewersOf(ctx: OperationContext, author: string | null) {
  const team = await ctx
    .call<{ members: { id: string; name: string; role: string }[] }>("team.members", {})
    .catch(() => null);
  return (team?.members ?? [])
    .filter((member) => REVIEWER_ROLES.has(member.role) && member.id !== author)
    .map((member) => member.name.split(" ")[0] ?? member.name);
}

/** The checks in the reader's language; a review waiting names who may give it. */
async function renderChecks(ctx: OperationContext, row: PullRow, checks: Checks) {
  // The screen drifts: the review waits for the fix (board FinTicketsEcart).
  const afterFix = checks.screen.state === "failed" && checks.review.state === "pending";
  const reviewers =
    !afterFix &&
    checks.review.state === "pending" &&
    checks.review.key === "tickets.check.reviewWaiting"
      ? await reviewersOf(ctx, row.personId ?? null)
      : [];
  return CHECK_IDS.map((id) => {
    const result = checks[id];
    let said: MessageRef = { key: result.key, params: result.params };
    if (id === "screen") {
      return { id, state: result.state, detail: sayScreen(ctx.t, result.key, result.params) };
    }
    if (id === "review" && afterFix) said = { key: "tickets.check.reviewAfterFix" };
    else if (result.key === "tickets.check.reviewWaiting") {
      said =
        reviewers.length > 0
          ? {
              key: result.key,
              params: {
                names: new Intl.ListFormat(ctx.locale, { type: "disjunction" }).format(reviewers),
              },
            }
          : { key: "tickets.check.reviewWaitingAnyone" };
    }
    return { id, state: result.state, detail: ctx.t(said) };
  });
}

const TicketInput = z.object({ projectId: z.uuid(), ticket: TicketKey });

export const readPullRequest = defineOperation({
  id: "tickets.pullRequest",
  summary:
    "A ticket's pull request as its Pull request tab shows it (KO-907; `ticket` is its key, such as TK-110): the open one, else the latest (null before any), with its repository, number, title, GitHub address, head branch and base, state (open, merged, closed), who opened it and when, and its five checks in order, each pending, passed or failed with what it says in the reader's language: tests (the CI's report, else GitHub's check runs), the ticket's scenarios (its tests tagged @TS-nnn), the screen conforming to the validated one (KO-908), the signed version, and a human review on GitHub (a bot's or an app's approval never counts). `blocking` says a check failed. Also the branch and title conventions an agent follows so Koklo finds it. Koklo never merges: a person merges on GitHub. The agency's.",
  permission: "tickets.read",
  effect: "read",
  input: TicketInput,
  output: PullRequestOut,
  async run({ input, ctx }) {
    const ticket = await ticketOf(ctx, input.projectId, input.ticket);
    const conventions = {
      branch: branchOf(ticket.number, ticket.title),
      titleSuffix: pullRequestSuffix(ticket.number),
    };
    const row = (await latestPullRequests(ctx, [ticket.id])).get(ticket.id);
    const key = ticketKey(ticket.number);
    if (!row) return { key, conventions, pullRequest: null };
    // The version may have been signed or tagged since the last event: read it now.
    const version = await versionStanding(ctx, input.projectId, ticket.version);
    const checks = version ? { ...row.checks, version } : row.checks;
    const names = row.personId ? await ctx.people.names([row.personId]) : new Map<string, string>();
    const name = row.personId ? (names.get(row.personId) ?? null) : null;
    return {
      key,
      conventions,
      pullRequest: {
        repository: row.repository,
        number: row.number,
        title: row.title,
        url: pullRequestUrl(row.repository, row.number),
        headBranch: row.headBranch,
        base: row.base,
        state: (PULL_REQUEST_STATES as readonly string[]).includes(row.state)
          ? (row.state as PullRequestState)
          : "open",
        openedAt: row.openedAt.toISOString(),
        mergedAt: row.mergedAt ? row.mergedAt.toISOString() : null,
        openedBy: {
          kind: row.agentTokenId
            ? ("agent" as const)
            : row.personId
              ? ("person" as const)
              : ("github" as const),
          name,
          login: row.login ?? null,
        },
        checks: await renderChecks(ctx, row, checks),
        blocking: isBlocking(checks),
        checkedAt: row.updatedAt.toISOString(),
      },
    };
  },
});

/** The ticket and its version's standing, read before the transaction opens. */
async function gather(ctx: OperationContext, input: { projectId: string; ticket: number }) {
  const ticket = await ticketOf(ctx, input.projectId, input.ticket);
  return { ticket, version: await versionStanding(ctx, input.projectId, ticket.version) };
}
type Gathered = Awaited<ReturnType<typeof gather>>;

const WrittenPull = z.object({
  key: z.string(),
  number: z.number().int(),
  state: z.enum(PULL_REQUEST_STATES),
  checks: z.array(z.object({ id: z.enum(CHECK_IDS), state: z.enum(CHECK_STATES) })),
  blocking: z.boolean(),
});

const writtenPull = (ticket: TicketRow, row: PullRow) => ({
  key: ticketKey(ticket.number),
  number: row.number,
  state: row.state as PullRequestState,
  checks: CHECK_IDS.map((id) => ({ id, state: row.checks[id].state })),
  blocking: isBlocking(row.checks),
});

export const linkPullRequest = defineOperation({
  id: "tickets.linkPullRequest",
  summary:
    "Links a pull request to a ticket (KO-907; `ticket` is its key, such as TK-110), as the agent that opened it reports it: its `repository` (owner/name), `number`, `headBranch`, `base`, and optionally its `title` (the ticket's title and (TK-110) by default) and head commit `headSha`. Koklo finds it by itself through GitHub too (a branch starting with tk-110 or a title holding (TK-110)). Opening it moves the ticket to in_review and adds the step to the agent's session; its five checks start (tickets.pullRequest). Linking again updates it. Refused when the pull request belongs to another ticket (tickets.error.pullRequestElsewhere). Koklo never merges: a person merges on GitHub. The agency's, not the Designer's (tickets.manage).",
  permission: "tickets.manage",
  effect: "write",
  input: TicketInput.extend({
    repository: Repository,
    number: z.number().int().min(1),
    headBranch: Branch,
    base: Branch,
    title: z.string().trim().min(1).max(256).optional(),
    headSha: Sha.optional(),
  }),
  output: WrittenPull,
  prepare: ({ input, ctx }) => gather(ctx, input),
  async run({ input, ctx, prepared }) {
    const { ticket, version } = (prepared as Gathered | undefined) ?? (await gather(ctx, input));
    const token = agentTokenOf(ctx);
    const person = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    const row = await recordPull(
      ctx,
      ticket,
      {
        repository: input.repository,
        number: input.number,
        title: input.title ?? `${ticket.title} ${pullRequestSuffix(ticket.number)}`,
        headBranch: input.headBranch,
        base: input.base,
        headSha: input.headSha?.toLowerCase() ?? null,
        state: "open",
      },
      { agentTokenId: token, personId: person },
      "agent",
      version,
    );
    return writtenPull(ticket, row);
  },
  log: ({ output }) =>
    message("tickets.log.pullRequestLinked", { key: output.key, number: output.number }),
  logWindowMinutes: 60,
});

/** A test as the CI reports it (the Kit's shape, shared with `acceptance.reportRun`). */
const TestOut = reportedTest;

export const reportTests = defineOperation({
  id: "tickets.reportTests",
  summary: `Reports the tests the CI ran on a ticket's open pull request (KO-907; \`ticket\` is its key, such as TK-110): every test with its \`name\` and \`outcome\` (passed, failed, skipped) and its scenario \`tags\` (@TS-016; those in its name count too), ${REPORT_TESTS_MAX} tests at most, and optionally the head commit \`headSha\` they ran on. The checks Tests (48 sur 48 passent) and the ticket's scenarios (its tests tagged with the @TS-nnn of its features) are recomputed from it; a new report replaces the last. Refused without an open pull request (tickets.error.noPullRequest). The agency's, not the Designer's (tickets.manage).`,
  permission: "tickets.manage",
  effect: "write",
  input: TicketInput.extend({
    tests: z.array(TestOut).min(1).max(REPORT_TESTS_MAX),
    headSha: Sha.optional(),
  }),
  output: WrittenPull.extend({
    tests: z.object({ passed: z.number().int(), total: z.number().int() }),
  }),
  prepare: ({ input, ctx }) => gather(ctx, input),
  async run({ input, ctx, prepared }) {
    const { ticket, version } = (prepared as Gathered | undefined) ?? (await gather(ctx, input));
    const row = (await latestPullRequests(ctx, [ticket.id])).get(ticket.id);
    if (row?.state !== "open") {
      throw new Conflict({
        key: "tickets.error.noPullRequest",
        params: { key: ticketKey(ticket.number) },
        message: `${ticketKey(ticket.number)} has no open pull request yet.`,
      });
    }
    const report = reportOf(input.tests, new Date(), input.headSha?.toLowerCase() ?? null);
    const updated = await refreshFacts(ctx, row, ticket, { ...row.facts, report }, version);
    return {
      ...writtenPull(ticket, updated),
      tests: { passed: report.passed, total: report.total },
    };
  },
  // The CI reports on every push: the checks say it, the project's log does not.
  log: () => null,
});
