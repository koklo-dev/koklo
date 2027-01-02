import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import {
  ticketsPullRequests,
  ticketsScreenCaptures,
  ticketsScreenChecks,
  ticketsSessionSteps,
  ticketsSessions,
  ticketsSprints,
  ticketsTickets,
} from "../src/db/tables.ts";
import { checksOf, NO_FACTS, screenCheck } from "../src/domain/checks.ts";
import {
  CAPTURE_MAX_BYTES,
  captureOf,
  compareScreens,
  driftOf,
  failedDrift,
  type KeyBox,
} from "../src/domain/screen.ts";
import { readSprint } from "../src/operations/board.ts";
import { readPullRequest } from "../src/operations/pull-request.ts";
import { pushScreen, readScreenCheck, requestFix } from "../src/operations/screen.ts";
import { sayScreen } from "../src/operations/screen-rows.ts";
import { readMine } from "../src/operations/session.ts";
import { readSprints } from "../src/operations/sprints.ts";
import { readBrief, readTicket } from "../src/operations/ticket.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const KARIM_AGENT = { kind: "agent", userId: "karim", agentId: "token-karim" };
const AWA = { kind: "person", userId: "awa" };
const HEAD = "d".repeat(40);
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

type Row = Record<string, unknown>;

/** S-04 on the desktop: a title, a slot and the `Continuer` button. */
const MOCKUP: KeyBox[] = [
  { key: "title", x: 24, y: 24, width: 400, height: 28, role: "heading", text: "Choisissez" },
  { key: "slot", x: 24, y: 120, width: 88, height: 28, role: "button", text: "14:00" },
  { key: "cta", x: 386, y: 268, width: 107, height: 40, role: "button", text: "Continuer" },
];
const moved = (key: string, by: Partial<KeyBox>): KeyBox[] =>
  MOCKUP.map((box) => (box.key === key ? { ...box, ...by } : box));

describe("the comparison of a built screen with its mockup", () => {
  it("finds the largest move or resize, and fails beyond the limit", () => {
    const sixLower = compareScreens(MOCKUP, moved("cta", { y: 274 }), 4);
    expect(sixLower).toMatchObject({ drift: 6, passed: false, limit: 4, missing: [] });
    expect(sixLower.drifts).toEqual([
      expect.objectContaining({ key: "cta", role: "button", text: "Continuer", kind: "down" }),
    ]);
    const oneOff = compareScreens(MOCKUP, moved("title", { x: 25, width: 399.4 }), 4);
    expect(oneOff).toMatchObject({ drift: 1, passed: true, drifts: [] });
    expect(compareScreens(MOCKUP, moved("cta", { y: 272 }), 4).passed).toBe(true);
  });

  it("fails a key missing from the built page, naming it", () => {
    const result = compareScreens(
      MOCKUP,
      MOCKUP.filter((box) => box.key !== "cta"),
      4,
    );
    expect(result.passed).toBe(false);
    expect(result.missing).toEqual([{ key: "cta", role: "button", text: "Continuer" }]);
    // A key drawn twice counts by its first box; an element without text is named by its key.
    expect(
      compareScreens(
        [{ key: "card", x: 0, y: 0, width: 10, height: 10 }, ...MOCKUP.slice(0, 1)],
        [],
        4,
      ).missing[0],
    ).toEqual({ key: "card", role: "other", text: "card" });
  });

  it("says each way an element drifts", () => {
    const base: KeyBox = { key: "k", x: 10, y: 10, width: 10, height: 10 };
    const kind = (by: Partial<KeyBox>) => driftOf(base, { ...base, ...by }).kind;
    expect([
      kind({ y: 5 }),
      kind({ x: 20 }),
      kind({ x: 0 }),
      kind({ width: 30 }),
      kind({ width: 2 }),
      kind({ height: 30 }),
      kind({ height: 1 }),
    ]).toEqual(["up", "right", "left", "wider", "narrower", "taller", "shorter"]);
  });

  it("measures a capture and keeps the largest failed drift", () => {
    expect(captureOf(PNG)).toMatchObject({ png: true });
    expect(captureOf("R0lGODlh").png).toBe(false);
    expect(captureOf("A".repeat(8)).bytes).toBe(6);
    expect(
      failedDrift([
        { passed: false, drift: 6 },
        { passed: true, drift: 1 },
      ]),
    ).toBe(6);
    expect(failedDrift([{ passed: true, drift: 2 }])).toBeNull();
  });
});

describe("the pull request's check Écran conforme", () => {
  const verdict = (passed: boolean, drift: number, worst = false, missing = false) => ({
    passed,
    drift,
    worst: worst
      ? {
          key: "cta",
          role: "button" as const,
          text: "Continuer",
          kind: "down" as const,
          pixels: drift,
          dx: 0,
          dy: drift,
          dw: 0,
          dh: 0,
        }
      : null,
    missing: missing ? { key: "cta", role: "button" as const, text: "Continuer" } : null,
  });
  const fact = (supports: Row, expected = ["desktop", "phone"]) => ({
    ...NO_FACTS,
    screen: { screen: "S-04", limit: 4, expected, supports } as never,
  });

  it("waits, passes, fails on a drift or a missing key, and waits for the other support", () => {
    expect(screenCheck(NO_FACTS).key).toBe("tickets.check.screenWaiting");
    expect(screenCheck(fact({ desktop: verdict(true, 1), phone: verdict(true, 0) }))).toEqual({
      state: "passed",
      key: "tickets.check.screenPassed",
      params: { screen: "S-04", limit: 4, drift: 1 },
    });
    expect(screenCheck(fact({ desktop: verdict(false, 6, true) }))).toMatchObject({
      state: "failed",
      key: "tickets.check.screenDrift",
      params: { screen: "S-04", role: "button", text: "Continuer", pixels: 6, kind: "down" },
    });
    expect(screenCheck(fact({ desktop: verdict(false, 0, false, true) }))).toMatchObject({
      state: "failed",
      key: "tickets.check.screenMissing",
    });
    expect(screenCheck(fact({ desktop: verdict(true, 1) }))).toEqual({
      state: "pending",
      key: "tickets.check.screenPartial",
      params: { screen: "S-04", support: "phone" },
    });
    const checks = checksOf(fact({ desktop: verdict(true, 1) }, ["desktop"]), [], {
      state: "passed",
      key: "x",
      params: {},
    });
    expect(checks.screen.state).toBe("passed");
  });

  it("names the element in the reader's words", () => {
    const t = vi.fn((key: string, params?: Row) => `${key}${JSON.stringify(params ?? {})}`);
    expect(sayScreen(t as never, "tickets.check.screenWaiting")).toBe(
      "tickets.check.screenWaiting{}",
    );
    sayScreen(t as never, "tickets.check.screenDrift", { role: "button", text: "Continuer" });
    expect(t).toHaveBeenCalledWith("tickets.element.named", { role: "button", text: "Continuer" });
  });
});

function contextOf(
  options: { actor?: Row; pulls?: Row[]; screens?: Row[]; mockups?: boolean } = {},
) {
  const tables = new Map<unknown, Row[]>([
    [
      ticketsTickets,
      [
        {
          id: "id-112",
          projectId: PROJECT,
          number: 112,
          title: "Choisir son créneau",
          version: "0.1.0",
          sprint: 2,
          state: "in_progress",
          position: 0,
          screenId: "S-04",
          featureIds: ["F-004"],
          blockedReason: null,
          assigneeId: "karim",
          doneAt: null,
        },
        {
          id: "id-113",
          projectId: PROJECT,
          number: 113,
          title: "Sans écran",
          version: "0.1.0",
          sprint: 2,
          state: "to_do",
          position: 1,
          screenId: null,
          featureIds: [],
          blockedReason: null,
          assigneeId: "karim",
          doneAt: null,
        },
      ],
    ],
    [
      ticketsSessions,
      [
        {
          id: "session-1",
          projectId: PROJECT,
          ticketId: "id-112",
          agentTokenId: "token-karim",
          personId: "karim",
          client: "claude-code",
          startedAt: new Date("2027-02-19T09:00:00Z"),
          endedAt: null,
          state: "working",
        },
      ],
    ],
    [ticketsSessionSteps, []],
    [ticketsPullRequests, options.pulls ?? []],
    [ticketsScreenChecks, options.screens ?? []],
    [ticketsScreenCaptures, []],
    [ticketsSprints, [{ number: 2, startsOn: "2020-01-08", endsOn: "2999-01-14" }]],
  ]);
  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(
      ([key, value]) =>
        !(key in row) || (Array.isArray(value) ? value.includes(row[key]) : row[key] === value),
    );
  const select = vi.fn(async (table: unknown, query?: { where?: Row; orderBy?: unknown }) => {
    const rows = (tables.get(table) ?? []).filter((row) => matches(row, query?.where));
    return table === ticketsScreenChecks
      ? [...rows].sort((a, b) => Number(b.pushedAt) - Number(a.pushedAt))
      : rows;
  });
  let made = 0;
  const insert = vi.fn(async (table: unknown, values: Row) => {
    made += 1;
    const row = { id: `new-${made}`, updatedAt: new Date(), ...values };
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
    if (operation === "versions.list")
      return { versions: [{ number: "0.1.0", state: "construction" }] };
    if (operation === "versions.get")
      return { signature: { tag: { name: "spec-v0.1.0", state: "set" } } };
    if (operation === "design.brief") {
      return {
        screen: { id: "S-04", title: "Choix du créneau" },
        driftLimit: 4,
        mockup: {
          supports: ["desktop", "phone"],
          revision: 3,
          documents: [
            { support: "desktop", html: "<main data-k='page'></main>" },
            { support: "phone", html: "<main data-k='page'></main>" },
          ],
        },
        supports: [
          { id: "desktop", width: 1280 },
          { id: "phone", width: 390 },
        ],
      };
    }
    if (operation === "mockups.mockup") {
      if (options.mockups === false) throw new Error("off");
      return {
        validated: {
          at: "2027-02-08T10:00:00Z",
          supports: ["phone", "desktop"],
          by: "Marie Lefèvre",
        },
      };
    }
    if (operation === "team.members") return { members: [] };
    throw new Error(`Unexpected ${operation}`);
  });
  const t = vi.fn((ref: string | { key: string; params?: Row }, params?: Row) =>
    typeof ref === "string"
      ? `${ref} ${JSON.stringify(params ?? {})}`
      : `${ref.key} ${JSON.stringify(ref.params ?? {})}`,
  );
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    locale: "fr",
    timeZone: "Europe/Paris",
    actor: options.actor ?? KARIM_AGENT,
    can: async () => true,
    call,
    emit,
    t,
    db: { select, insert, update },
    people: { names: async () => new Map([["karim", "Karim Haidara"]]) },
  } as unknown as OperationContext;
  return { ctx, tables, emit };
}

const openPull = (): Row => ({
  id: "pull-44",
  projectId: PROJECT,
  ticketId: "id-112",
  repository: "acme/portail",
  number: 44,
  title: "Choisir son créneau (TK-112)",
  headBranch: "tk-112-creneau",
  base: "develop",
  headSha: HEAD,
  state: "open",
  agentTokenId: "token-karim",
  personId: "karim",
  login: null,
  openedAt: new Date("2027-02-19T10:00:00Z"),
  mergedAt: null,
  updatedAt: new Date("2027-02-19T10:00:00Z"),
  facts: NO_FACTS,
  checks: checksOf(NO_FACTS, ["@TS-004"], { state: "passed", key: "x", params: {} }),
});

const push = (built: KeyBox[], extra: Row = {}) => ({
  projectId: PROJECT,
  ticket: "TK-112",
  supports: [
    { support: "desktop" as const, width: 1280, height: 800, mockup: MOCKUP, built, capture: PNG },
  ],
  ...extra,
});

describe("tickets.pushScreen", () => {
  it("fails the pull request's check and draws the drift on the card when `cta` sits 6 px lower", async () => {
    const { ctx, tables } = contextOf({ pulls: [openPull()] });
    const pushed = await runOperation(pushScreen, push(moved("cta", { y: 274 })), ctx);
    expect(pushed).toMatchObject({
      key: "TK-112",
      screen: "S-04",
      limit: 4,
      passed: false,
      drift: 6,
    });
    expect(pushed.supports[0]?.drifts[0]).toMatchObject({ key: "cta", pixels: 6, kind: "down" });
    expect(pushed.check?.state).toBe("failed");
    expect(tables.get(ticketsScreenChecks)?.[0]).toMatchObject({
      ticketId: "id-112",
      pullRequestId: "pull-44",
      headSha: HEAD,
      screenId: "S-04",
      mockupRevision: 3,
      support: "desktop",
      drift: 6,
      passed: false,
      agentTokenId: "token-karim",
      pushedBy: "karim",
    });
    expect(tables.get(ticketsScreenCaptures)?.[0]).toMatchObject({ png: PNG });
    const pull = tables.get(ticketsPullRequests)?.[0] as { checks: { screen: Row } };
    expect(pull.checks.screen).toMatchObject({ state: "failed", key: "tickets.check.screenDrift" });
    expect(tables.get(ticketsSessionSteps)?.[0]).toMatchObject({
      source: "koklo",
      messageKey: "tickets.step.screenPushed",
    });
    const sprint = await runOperation(readSprint, { projectId: PROJECT, sprint: 2 }, ctx);
    expect(sprint.tickets.find((ticket) => ticket.key === "TK-112")?.drift).toBe(6);
    const sprints = await runOperation(readSprints, { projectId: PROJECT }, ctx);
    // Its pull request waits for a review first (KO-903's order).
    expect(sprints.waiting.find((row) => row.key === "TK-112")?.reason.kind).toBe("review");
    const tab = await runOperation(readPullRequest, { projectId: PROJECT, ticket: "TK-112" }, ctx);
    expect(tab.pullRequest?.blocking).toBe(true);
    expect(tab.pullRequest?.checks.find((check) => check.id === "review")?.detail).toContain(
      "tickets.check.reviewAfterFix",
    );
    const page = await runOperation(readTicket, { projectId: PROJECT, ticket: "TK-112" }, ctx);
    expect(page.screen?.pushed).toBe(true);
  });

  it("passes with a drift of 1 px once both validated supports are pushed", async () => {
    const { ctx } = contextOf({ pulls: [openPull()] });
    const one = await runOperation(pushScreen, push(moved("cta", { y: 269 })), ctx);
    expect(one).toMatchObject({ passed: true, drift: 1, check: { state: "pending" } });
    const both = await runOperation(
      pushScreen,
      {
        projectId: PROJECT,
        ticket: "TK-112",
        supports: [{ support: "phone", width: 390, height: 844, mockup: MOCKUP, built: MOCKUP }],
      },
      ctx,
    );
    expect(both.check).toEqual({
      state: "passed",
      detail: 'tickets.check.screenPassed {"screen":"S-04","limit":4,"drift":1}',
    });
  });

  it("is stored without a pull request, and refused for a ticket without screen, a support not validated or a capture", async () => {
    const { ctx, tables } = contextOf({ mockups: false });
    const alone = await runOperation(pushScreen, push(moved("cta", { y: 276 })), ctx);
    expect(alone).toMatchObject({ passed: false, drift: 8, check: null });
    expect(tables.get(ticketsScreenChecks)?.[0]).toMatchObject({
      pullRequestId: null,
      headSha: null,
    });
    const sprints = await runOperation(readSprints, { projectId: PROJECT }, ctx);
    expect(sprints.waiting[0]).toMatchObject({
      key: "TK-112",
      reason: { kind: "drift", pixels: 8 },
    });
    await expect(
      runOperation(pushScreen, push(MOCKUP, { ticket: "TK-113" }), ctx),
    ).rejects.toMatchObject({
      messageKey: "tickets.error.noScreen",
    });
    const tablet = push(MOCKUP);
    (tablet.supports[0] as Row).support = "tablet";
    await expect(runOperation(pushScreen, tablet, ctx)).rejects.toMatchObject({
      messageKey: "tickets.error.supportNotValidated",
    });
    const gif = push(MOCKUP);
    (gif.supports[0] as Row).capture = "R0lGODlhAQABAAAAACw=";
    await expect(runOperation(pushScreen, gif, ctx)).rejects.toMatchObject({
      messageKey: "tickets.error.captureNotPng",
    });
    const large = push(MOCKUP);
    (large.supports[0] as Row).capture = `${PNG.slice(0, 11)}${"A".repeat(
      Math.ceil((CAPTURE_MAX_BYTES * 4) / 3) + 8,
    )}`;
    await expect(runOperation(pushScreen, large, ctx)).rejects.toMatchObject({
      messageKey: "tickets.error.captureTooLarge",
    });
  });
});

describe("the comparison page and the fix asked of the agent", () => {
  it("reads both screens with the capture, marks the drift and asks the fix Karim's agent then reads", async () => {
    const { ctx, tables } = contextOf({ pulls: [openPull()] });
    await runOperation(pushScreen, push(moved("cta", { y: 274 })), ctx);
    const page = await runOperation(
      readScreenCheck,
      { projectId: PROJECT, ticket: "TK-112", captures: true },
      { ...ctx, actor: AWA } as OperationContext,
    );
    expect(page).toMatchObject({
      key: "TK-112",
      screen: { id: "S-04", title: "Choix du créneau", limit: 4 },
      pullRequest: { number: 44 },
      check: { state: "failed" },
      canManage: true,
    });
    expect(page.supports.map((item) => item.support)).toEqual(["desktop", "phone"]);
    const desktop = page.supports[0]?.built;
    expect(desktop).toMatchObject({
      passed: false,
      drift: 6,
      stale: false,
      capture: `data:image/png;base64,${PNG}`,
      fixRequested: false,
      drifts: [
        { key: "cta", pixels: 6, kind: "down", box: { x: 386, y: 274, width: 107, height: 40 } },
      ],
    });
    expect(desktop?.banner?.title).toMatch(/^Tickets.compare.bannerDrift/);
    expect(desktop?.banner?.lead).toContain('"name":"Marie"');
    expect(page.supports[1]).toMatchObject({
      support: "phone",
      built: null,
      mockup: { width: 390 },
    });

    const asAwa = { ...ctx, actor: AWA } as OperationContext;
    const asked = await runOperation(requestFix, { projectId: PROJECT, ticket: "TK-112" }, asAwa);
    expect(asked).toEqual({ key: "TK-112", elements: 1, requested: true });
    expect(requestFix.log?.({ output: asked } as never)).toEqual({
      key: "tickets.log.fixRequested",
      params: { key: "TK-112" },
    });
    expect(tables.get(ticketsScreenChecks)?.[0]).toMatchObject({ fixRequestedBy: "awa" });
    expect(tables.get(ticketsSessionSteps)?.at(-1)).toMatchObject({
      messageKey: "tickets.step.fixRequested",
      params: expect.objectContaining({ screen: "S-04", count: 1 }),
    });
    const again = await runOperation(requestFix, { projectId: PROJECT, ticket: "TK-112" }, asAwa);
    expect(again.requested).toBe(false);
    expect(requestFix.log?.({ output: again } as never)).toBeNull();

    const mine = await runOperation(readMine, { projectId: PROJECT }, ctx);
    const own = (read: typeof mine) => read.tickets.find((ticket) => ticket.key === "TK-112");
    expect(own(mine)?.fix?.elements).toEqual([
      expect.objectContaining({ support: "desktop", key: "cta", kind: "down", pixels: 6 }),
    ]);
    const brief = await runOperation(readBrief, { projectId: PROJECT, ticket: "TK-112" }, ctx);
    expect(brief.fix?.limit).toBe(4);
    const reread = await runOperation(
      readScreenCheck,
      { projectId: PROJECT, ticket: "TK-112" },
      asAwa,
    );
    expect(reread.supports[0]?.built).toMatchObject({ fixRequested: true, capture: null });

    // Fixed: the new push passes and no fix waits any more.
    await runOperation(pushScreen, push(MOCKUP), ctx);
    expect(own(await runOperation(readMine, { projectId: PROJECT }, ctx))?.fix).toBeNull();
  });

  it("refuses a fix when nothing drifts, and reads a ticket without screen", async () => {
    const { ctx } = contextOf();
    await expect(
      runOperation(requestFix, { projectId: PROJECT, ticket: "TK-112" }, ctx),
    ).rejects.toMatchObject({ messageKey: "tickets.error.nothingToFix" });
    const none = await runOperation(readScreenCheck, { projectId: PROJECT, ticket: "TK-113" }, ctx);
    expect(none).toMatchObject({ screen: null, supports: [], pullRequest: null });
    expect(none.check.state).toBe("pending");
  });
});
