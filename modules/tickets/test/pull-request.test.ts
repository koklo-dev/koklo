import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { tickets as ticketsModule } from "../koklo.module.ts";
import {
  ticketsPullRequests,
  ticketsSessionSteps,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "../src/db/tables.ts";
import { readSprint } from "../src/operations/board.ts";
import {
  applyGithubEvent,
  type GithubEvent,
  linkPullRequest,
  readPullRequest,
  reportTests,
} from "../src/operations/pull-request.ts";
import { readSprints } from "../src/operations/sprints.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const MOUSSA_AGENT = { kind: "agent", userId: "moussa", agentId: "token-moussa" };
const SYSTEM = { kind: "system" };
const HEAD = "b".repeat(40);
const NEXT = "c".repeat(40);
const REPO = "acme/portail";

type Row = Record<string, unknown>;

/** Sprint 2: TK-110 in progress with Moussa's agent at work, TK-111 to do. */
function tickets(): Row[] {
  const row = (number: number, state: string, position: number, extra: Row = {}) => ({
    id: `id-${number}`,
    projectId: PROJECT,
    number,
    title: number === 110 ? "Payer l’acompte" : `Ticket ${number}`,
    version: "0.1.0",
    sprint: 2,
    state,
    position,
    screenId: "S-06",
    featureIds: number === 110 ? ["F-016", "F-017", "F-011"] : [],
    blockedReason: null,
    assigneeId: "moussa",
    doneAt: null,
    ...extra,
  });
  return [row(110, "in_progress", 0), row(111, "to_do", 0), row(112, "in_review", 0)];
}

function contextOf(
  options: { actor?: Row; pulls?: Row[]; version?: "unsigned" | "fails"; team?: Row[] } = {},
) {
  const tables = new Map<unknown, Row[]>([
    [ticketsTickets, tickets()],
    [
      ticketsSessions,
      [
        {
          id: "session-1",
          projectId: PROJECT,
          ticketId: "id-110",
          agentTokenId: "token-moussa",
          personId: "moussa",
          client: "claude-code",
          startedAt: new Date("2027-02-19T09:11:00Z"),
          endedAt: null,
          state: "working",
        },
      ],
    ],
    [ticketsSessionSteps, []],
    [ticketsPullRequests, options.pulls ?? []],
    [
      ticketsSprints,
      [
        { number: 1, startsOn: "2020-01-01", endsOn: "2020-01-07" },
        { number: 2, startsOn: "2020-01-08", endsOn: "2999-01-14" },
      ],
    ],
  ]);
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(
      ([key, value]) =>
        !(key in row) || (Array.isArray(value) ? value.includes(row[key]) : row[key] === value),
    );
  const select = vi.fn(async (table: unknown, query?: { where?: Row }) =>
    (tables.get(table) ?? []).filter((row) => matches(row, query?.where)),
  );
  let made = 0;
  const insert = vi.fn(async (table: unknown, values: Row) => {
    made += 1;
    const row = {
      id: `new-${made}`,
      createdAt: new Date(),
      updatedAt: new Date("2027-02-19T10:58:00Z"),
      ...values,
    };
    tables.get(table)?.push(row);
    return row;
  });
  const update = vi.fn(async (table: unknown, where: Row, changes: Row) => {
    const rows = (tables.get(table) ?? []).filter((row) => matches(row, where));
    for (const row of rows) Object.assign(row, changes);
    return rows;
  });
  const emit = vi.fn(async () => undefined);
  const call = vi.fn(async (operation: string) => {
    if (operation === "versions.list") {
      return { versions: [{ number: "0.1.0", state: "construction" }] };
    }
    if (operation === "versions.get") {
      if (options.version === "fails") throw new Error("down");
      return options.version === "unsigned"
        ? { signature: null }
        : { signature: { tag: { name: "spec-v0.1.0", state: "set" } } };
    }
    if (operation === "team.members") {
      return {
        members: options.team ?? [
          { id: "moussa", name: "Moussa Keita", role: "dev" },
          { id: "awa", name: "Awa Diallo", role: "admin" },
          { id: "karim", name: "Karim Haidara", role: "dev" },
          { id: "lea", name: "Léa Martin", role: "designer" },
        ],
      };
    }
    throw new Error(`Unexpected ${operation}`);
  });
  const names = vi.fn(
    async (ids: readonly string[]) =>
      new Map(
        ids.flatMap((id) => (id === "moussa" ? [[id, "Moussa Keita"]] : [])) as [string, string][],
      ),
  );
  const t = vi.fn((ref: string | { key: string; params?: Row }) =>
    typeof ref === "string" ? ref : `${ref.key} ${JSON.stringify(ref.params ?? {})}`,
  );
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    locale: "fr",
    timeZone: "Europe/Paris",
    actor: options.actor ?? MOUSSA_AGENT,
    can: async () => true,
    call,
    emit,
    t,
    db: { select, insert, update },
    people: { names },
  } as unknown as OperationContext;
  return { ctx, tables, emit };
}

const opened = (
  extra: Partial<Extract<GithubEvent, { kind: "pull_request" }>["pullRequest"]> = {},
) =>
  ({
    kind: "pull_request",
    repository: REPO,
    pullRequest: {
      number: 42,
      title: "Payer l’acompte (TK-110)",
      headBranch: "tk-110-acompte",
      headSha: HEAD,
      base: "develop",
      state: "open",
      merged: false,
      author: { login: "moussa-k", bot: false },
      ...extra,
    },
  }) as const satisfies GithubEvent;

const ticket110 = (tables: Map<unknown, Row[]>) =>
  tables.get(ticketsTickets)?.find((row) => row.number === 110);

describe("a pull request GitHub opens on a ticket's branch", () => {
  it("links it to TK-110, moves the ticket to À relire, notes the step and starts the five checks", async () => {
    const { ctx, tables, emit } = contextOf({ actor: SYSTEM });
    expect(await applyGithubEvent(ctx, PROJECT, opened())).toEqual(["TK-110"]);
    expect(ticket110(tables)?.state).toBe("in_review");
    const [pull] = tables.get(ticketsPullRequests) ?? [];
    expect(pull).toMatchObject({
      ticketId: "id-110",
      repository: REPO,
      number: 42,
      headBranch: "tk-110-acompte",
      base: "develop",
      headSha: HEAD,
      state: "open",
      // The agent whose session is open opened it, as far as Koklo can tell.
      agentTokenId: "token-moussa",
      personId: "moussa",
      login: "moussa-k",
    });
    expect(pull?.checks).toMatchObject({
      tests: { state: "pending" },
      scenarios: { state: "pending" },
      screen: { state: "pending" },
      version: { state: "pending", key: "tickets.check.versionUnknown" },
      review: { state: "pending" },
    });
    expect(tables.get(ticketsSessionSteps)).toEqual([
      expect.objectContaining({
        sessionId: "session-1",
        source: "github",
        messageKey: "tickets.step.pullRequest",
        params: { number: 42 },
      }),
    ]);
    expect(emit).toHaveBeenCalledWith("tickets.changed", { version: "0.1.0", tickets: 1 });
    // Delivered twice: nothing more.
    await applyGithubEvent(ctx, PROJECT, opened());
    expect(tables.get(ticketsPullRequests)).toHaveLength(1);
    expect(tables.get(ticketsSessionSteps)).toHaveLength(1);
  });

  it("finds it by its title, and ignores one of no ticket of this project", async () => {
    const { ctx, tables } = contextOf({ actor: SYSTEM });
    expect(await applyGithubEvent(ctx, PROJECT, opened({ headBranch: "feat/acompte" }))).toEqual([
      "TK-110",
    ]);
    expect(
      await applyGithubEvent(ctx, PROJECT, opened({ number: 50, headBranch: "main", title: "x" })),
    ).toEqual([]);
    expect(
      await applyGithubEvent(ctx, PROJECT, opened({ number: 51, headBranch: "tk-999-x" })),
    ).toEqual([]);
    expect(tables.get(ticketsPullRequests)).toHaveLength(1);
  });

  it("merged: an acceptance defect's ticket tells the Acceptance module it is done (KO-1007)", async () => {
    const { ctx, tables, emit } = contextOf({ actor: SYSTEM });
    const returnId = "00000000-0000-4000-8000-000000000007";
    Object.assign(ticket110(tables) as Row, { defect: "blocking", returnId });
    await applyGithubEvent(ctx, PROJECT, opened());
    await applyGithubEvent(ctx, PROJECT, opened({ state: "closed", merged: true }));
    expect(emit).toHaveBeenCalledWith("tickets.defectChanged", {
      returnId,
      ticket: "TK-110",
      done: true,
    });
  });

  it("merged: TK-110 is Terminé, dated, and its sprint counts one more done", async () => {
    const { ctx, tables } = contextOf({ actor: SYSTEM });
    await applyGithubEvent(ctx, PROJECT, opened());
    await applyGithubEvent(ctx, PROJECT, opened({ state: "closed", merged: true }));
    expect(ticket110(tables)).toMatchObject({ state: "done" });
    expect(ticket110(tables)?.doneAt).toBeInstanceOf(Date);
    expect(tables.get(ticketsPullRequests)?.[0]).toMatchObject({ state: "merged" });
    const counted = await runOperation(readSprint, { projectId: PROJECT, sprint: 2 }, {
      ...ctx,
      actor: MOUSSA_AGENT,
    } as OperationContext);
    expect(counted.sprint?.done).toBe(1);
    // Merged, it is no longer an open pull request on the card.
    expect(counted.tickets.find((row) => row.key === "TK-110")?.pullRequest).toBeNull();
  });

  it("closed without merging: back to En cours", async () => {
    const { ctx, tables } = contextOf({ actor: SYSTEM });
    await applyGithubEvent(ctx, PROJECT, opened());
    await applyGithubEvent(ctx, PROJECT, opened({ state: "closed" }));
    expect(ticket110(tables)?.state).toBe("in_progress");
    expect(tables.get(ticketsPullRequests)?.[0]).toMatchObject({ state: "closed" });
  });

  it("from another repository of the installation: only a pull request already linked with it", async () => {
    const { ctx, tables } = contextOf({ actor: SYSTEM });
    const other = { ...opened(), repository: "acme/api" } as const;
    expect(await applyGithubEvent(ctx, PROJECT, other, { link: false })).toEqual([]);
    expect(tables.get(ticketsPullRequests)).toHaveLength(0);
    await applyGithubEvent(ctx, PROJECT, other);
    const merged = {
      ...other,
      pullRequest: { ...other.pullRequest, state: "closed", merged: true },
    } as const;
    expect(await applyGithubEvent(ctx, PROJECT, merged, { link: false })).toEqual(["TK-110"]);
    expect(ticket110(tables)?.state).toBe("done");
    const push = {
      kind: "push",
      repository: "acme/api",
      branch: "tk-110-x",
      created: true,
      deleted: false,
    } as const;
    expect(await applyGithubEvent(ctx, PROJECT, push, { link: false })).toEqual([]);
  });

  it("a pull request already linked to another ticket stays with it", async () => {
    const { ctx, tables } = contextOf({ actor: SYSTEM });
    await applyGithubEvent(ctx, PROJECT, opened());
    expect(
      await applyGithubEvent(ctx, PROJECT, opened({ headBranch: "x", title: "Autre (TK-111)" })),
    ).toEqual([]);
    expect(tables.get(ticketsPullRequests)?.[0]).toMatchObject({ ticketId: "id-110" });
  });
});

describe("reviews, check runs and pushes from GitHub", () => {
  it("an app's approval leaves Relecture humaine pending; a person's passes it", async () => {
    const { ctx, tables } = contextOf({ actor: SYSTEM });
    await applyGithubEvent(ctx, PROJECT, opened());
    const review = (login: string, bot: boolean) =>
      ({
        kind: "review",
        repository: REPO,
        pullRequest: { number: 42 },
        review: { state: "approved", reviewer: { login, bot } },
      }) as const;
    await applyGithubEvent(ctx, PROJECT, review("reviewer-app", true));
    const pull = () => tables.get(ticketsPullRequests)?.[0] as { checks: Row };
    expect(pull().checks.review).toMatchObject({ state: "pending" });
    expect(await applyGithubEvent(ctx, PROJECT, review("awa", false))).toEqual(["TK-110"]);
    expect(pull().checks.review).toMatchObject({ state: "passed", params: { login: "awa" } });
    expect(
      await applyGithubEvent(ctx, PROJECT, { ...review("awa", false), pullRequest: { number: 7 } }),
    ).toEqual([]);
  });

  it("a check run of the head commit counts as the tests without a report; a new commit forgets it", async () => {
    const { ctx, tables } = contextOf({ actor: SYSTEM });
    await applyGithubEvent(ctx, PROJECT, opened());
    const run = (headSha: string) =>
      ({
        kind: "check",
        repository: REPO,
        check: { name: "test", headSha, status: "completed", conclusion: "failure" },
        pullRequests: [42],
      }) as const;
    expect(await applyGithubEvent(ctx, PROJECT, run(NEXT))).toEqual([]);
    expect(await applyGithubEvent(ctx, PROJECT, run(HEAD))).toEqual(["TK-110"]);
    const pull = () => tables.get(ticketsPullRequests)?.[0] as { checks: Row; facts: Row };
    expect(pull().checks.tests).toMatchObject({
      state: "failed",
      key: "tickets.check.githubFailed",
    });
    await applyGithubEvent(ctx, PROJECT, opened({ headSha: NEXT }));
    expect(pull().facts.runs).toEqual({});
    expect(pull().checks.tests).toMatchObject({ state: "pending" });
  });

  it("a ticket's branch pushed for the first time adds `A créé la branche` to the open session, once", async () => {
    const { ctx, tables } = contextOf({ actor: SYSTEM });
    const push = {
      kind: "push",
      repository: REPO,
      branch: "tk-110-acompte",
      created: true,
      deleted: false,
    } as const;
    expect(await applyGithubEvent(ctx, PROJECT, push)).toEqual(["TK-110"]);
    await applyGithubEvent(ctx, PROJECT, push);
    expect(tables.get(ticketsSessionSteps)).toEqual([
      expect.objectContaining({
        source: "github",
        messageKey: "tickets.step.branch",
        params: { branch: "tk-110-acompte" },
      }),
    ]);
    expect(await applyGithubEvent(ctx, PROJECT, { ...push, created: false })).toEqual([]);
    expect(await applyGithubEvent(ctx, PROJECT, { ...push, branch: "main" })).toEqual([]);
  });
});

describe("tickets.linkPullRequest and tickets.reportTests", () => {
  const link = {
    projectId: PROJECT,
    ticket: "TK-110",
    repository: REPO,
    number: 42,
    headBranch: "tk-110-acompte",
    base: "develop",
  };

  it("the agent links its pull request: À relire, its step in the agent's words, the version read", async () => {
    const { ctx, tables } = contextOf();
    const written = await runOperation(linkPullRequest, link, ctx);
    expect(written).toMatchObject({ key: "TK-110", number: 42, state: "open", blocking: false });
    expect(written.checks.find((check) => check.id === "version")?.state).toBe("passed");
    expect(tables.get(ticketsPullRequests)?.[0]).toMatchObject({
      title: "Payer l’acompte (TK-110)",
      agentTokenId: "token-moussa",
      personId: "moussa",
      login: null,
    });
    expect(ticket110(tables)?.state).toBe("in_review");
    expect(tables.get(ticketsSessionSteps)?.[0]).toMatchObject({ source: "agent" });
    expect(linkPullRequest.log?.({ input: link, output: written } as never)).toEqual({
      key: "tickets.log.pullRequestLinked",
      params: { key: "TK-110", number: 42 },
    });
  });

  it("refuses a pull request another ticket holds", async () => {
    const { ctx } = contextOf();
    await runOperation(linkPullRequest, link, ctx);
    await expect(
      runOperation(linkPullRequest, { ...link, ticket: "TK-111" }, ctx),
    ).rejects.toMatchObject({ messageKey: "tickets.error.pullRequestElsewhere" });
  });

  it("48 tests passing, 9 tagged with the ticket's scenarios: Tests and Scénarios du ticket pass", async () => {
    const { ctx } = contextOf();
    await runOperation(linkPullRequest, link, ctx);
    const tests = Array.from({ length: 48 }, (_, index) => ({
      name: index < 9 ? `criterion ${index}` : `unit ${index}`,
      outcome: "passed" as const,
      ...(index < 9 ? { tags: [["@TS-016", "@TS-017", "@TS-011"][index % 3] as string] } : {}),
    }));
    const written = await runOperation(
      reportTests,
      { projectId: PROJECT, ticket: "110", tests },
      ctx,
    );
    expect(written.tests).toEqual({ passed: 48, total: 48 });
    expect(written.checks.slice(0, 2)).toEqual([
      { id: "tests", state: "passed" },
      { id: "scenarios", state: "passed" },
    ]);
    const read = await runOperation(readPullRequest, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(read.pullRequest?.checks.map((check) => check.detail)).toEqual([
      'tickets.check.testsPassed {"passed":48,"total":48}',
      'tickets.check.scenariosPassed {"passed":9,"total":9,"tags":"@TS-016, @TS-017, @TS-011"}',
      "tickets.check.screenWaiting",
      'tickets.check.versionPassed {"tag":"spec-v0.1.0"}',
      // The team holding tickets.manage, the author's person left out.
      'tickets.check.reviewWaiting {"names":"Awa ou Karim"}',
    ]);
  });

  it("refuses a report without an open pull request", async () => {
    const { ctx } = contextOf();
    await expect(
      runOperation(
        reportTests,
        { projectId: PROJECT, ticket: "TK-110", tests: [{ name: "a", outcome: "passed" }] },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "tickets.error.noPullRequest" });
  });
});

describe("tickets.pullRequest", () => {
  it("before any: null, with the conventions Koklo finds it by", async () => {
    const { ctx } = contextOf();
    expect(
      await runOperation(readPullRequest, { projectId: PROJECT, ticket: "TK-110" }, ctx),
    ).toEqual({
      key: "TK-110",
      conventions: { branch: "tk-110-payer-l-acompte", titleSuffix: "(TK-110)" },
      pullRequest: null,
    });
  });

  it("#42 with its branch, who opened it, its address and its checks; the version read now", async () => {
    const { ctx } = contextOf({ actor: SYSTEM });
    await applyGithubEvent(ctx, PROJECT, opened());
    const reader = { ...ctx, actor: MOUSSA_AGENT } as OperationContext;
    const read = await runOperation(
      readPullRequest,
      { projectId: PROJECT, ticket: "TK-110" },
      reader,
    );
    expect(read.pullRequest).toMatchObject({
      repository: REPO,
      number: 42,
      title: "Payer l’acompte (TK-110)",
      url: "https://github.com/acme/portail/pull/42",
      headBranch: "tk-110-acompte",
      base: "develop",
      state: "open",
      mergedAt: null,
      openedBy: { kind: "agent", name: "Moussa Keita", login: "moussa-k" },
      blocking: false,
      checkedAt: "2027-02-19T10:58:00.000Z",
    });
    expect(read.pullRequest?.checks.map((check) => [check.id, check.state])).toEqual([
      ["tests", "pending"],
      ["scenarios", "pending"],
      ["screen", "pending"],
      ["version", "passed"],
      ["review", "pending"],
    ]);
  });

  it("an unsigned version blocks; a team with no reviewer says someone; a GitHub login alone", async () => {
    const { ctx, tables } = contextOf({ version: "unsigned", team: [] });
    await applyGithubEvent({ ...ctx, actor: SYSTEM } as OperationContext, PROJECT, opened());
    const pull = tables.get(ticketsPullRequests)?.[0] as Row;
    pull.agentTokenId = null;
    pull.personId = null;
    const read = await runOperation(readPullRequest, { projectId: PROJECT, ticket: "TK-110" }, ctx);
    expect(read.pullRequest?.blocking).toBe(true);
    expect(read.pullRequest?.openedBy).toEqual({ kind: "github", name: null, login: "moussa-k" });
    expect(read.pullRequest?.checks.at(-1)?.detail).toBe("tickets.check.reviewWaitingAnyone {}");
  });
});

describe("the board and the Sprints page read the pull request", () => {
  it("its number on the card; `Pull request à relire` first on the Sprints page until reviewed", async () => {
    const { ctx } = contextOf();
    await runOperation(
      linkPullRequest,
      {
        projectId: PROJECT,
        ticket: "TK-110",
        repository: REPO,
        number: 42,
        headBranch: "tk-110-acompte",
        base: "develop",
      },
      ctx,
    );
    const board = await runOperation(readSprint, { projectId: PROJECT, sprint: 2 }, ctx);
    expect(board.tickets.find((row) => row.key === "TK-110")?.pullRequest).toEqual({ number: 42 });
    const call = ctx.call as ReturnType<typeof vi.fn>;
    call.mockImplementation(async (operation: string) =>
      operation === "versions.list"
        ? { versions: [{ number: "0.1.0", state: "construction" }] }
        : { signature: null },
    );
    const sprints = await runOperation(readSprints, { projectId: PROJECT }, ctx);
    expect(sprints.waiting[0]).toMatchObject({ key: "TK-110", reason: { kind: "review" } });
  });
});

describe("Koklo never merges", () => {
  it("no operation of the module merges a pull request, on any door", () => {
    const ids = ticketsModule.operations.map((operation) => operation.id);
    expect(ids).toEqual(expect.arrayContaining(["tickets.pullRequest", "tickets.linkPullRequest"]));
    expect(ids.filter((id) => /merge/i.test(id))).toEqual([]);
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? entry.name === "generated"
            ? []
            : files(join(dir, entry.name))
          : [join(dir, entry.name)],
      );
    const root = join(import.meta.dirname, "..");
    for (const file of [...files(join(root, "src")), join(root, "koklo.module.ts")]) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/mergePullRequest|merge_pull_request/);
    }
  });
});
