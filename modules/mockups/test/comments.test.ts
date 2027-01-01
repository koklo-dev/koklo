import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { S04_DESKTOP, S04_PHONE } from "../src/demo/fin-mockups.ts";
import { type CommentRow, holdsKey, threadsOf } from "../src/domain/comments.ts";
import {
  listComments,
  pinComment,
  replyComment,
  resolveComment,
} from "../src/operations/comments.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const MARIE = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";
const LEA = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const WORD_ID = "0b8c2a52-34a1-4a7e-9d33-7f1f1bb7c0aa";
const screen = { projectId: PROJECT, screenId: "S-04" };

const row = (over: Partial<CommentRow> & { id: string }): CommentRow => ({
  revision: 3,
  kind: "word",
  support: "phone",
  elementKey: "cta",
  point: null,
  authorId: MARIE,
  text: "Pourquoi pas « Choisir ce créneau » sur le bouton ?",
  parentId: null,
  resolvedAt: null,
  resolvedBy: null,
  createdAt: new Date("2027-02-11T16:00:00.000Z"),
  ...over,
});

describe("threads of pinned words (KO-809)", () => {
  it("finds an element by its data-k in a sanitized document", () => {
    expect(holdsKey(S04_PHONE, "cta")).toBe(true);
    expect(holdsKey(S04_PHONE, "ct")).toBe(false);
    expect(holdsKey('<p data-k="a.b">x</p>', "a.b")).toBe(true);
    expect(holdsKey('<p data-k="axb">x</p>', "a.b")).toBe(false);
  });

  it("numbers the words in the order they were written and gathers their answers", () => {
    const threads = threadsOf(
      [
        row({ id: "b", createdAt: new Date("2027-02-11T17:00:00.000Z"), elementKey: null }),
        row({ id: "a" }),
        row({ id: "r", parentId: "a", authorId: LEA, text: "Bonne idée" }),
        row({ id: "c", kind: "change", support: null, elementKey: null }),
      ],
      3,
      new Map([["phone", S04_PHONE]]),
    );
    expect(threads.map((thread) => [thread.root.id, thread.number])).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect(threads[0]?.replies.map((reply) => reply.id)).toEqual(["r"]);
  });

  it("follows a new revision when the element is still drawn, else stays on its revision", () => {
    const threads = threadsOf(
      [
        row({ id: "kept", revision: 2 }),
        row({ id: "gone", revision: 2, elementKey: "removed-button" }),
        row({ id: "point", revision: 2, elementKey: null, point: { x: 10, y: 20 } }),
        row({ id: "now", revision: 3, elementKey: null, point: { x: 10, y: 20 } }),
      ],
      3,
      new Map([["phone", S04_PHONE]]),
    );
    expect(Object.fromEntries(threads.map((thread) => [thread.root.id, thread.current]))).toEqual({
      kept: true,
      gone: false,
      point: false,
      now: true,
    });
  });
});

/**
 * Marie's or Léa's context: S-04 with Marie, drawn on phone and desktop, revision 3; `design.clientScreens` as the Design
 * answers it; the comments table and the bell in memory.
 */
function contextOf(
  options: { team?: boolean; state?: "to_validate" | "validated"; rows?: CommentRow[] } = {},
) {
  const notify = vi.fn(async () => 1);
  const emit = vi.fn(async () => undefined);
  const rows: Record<string, unknown>[] = (options.rows ?? []).map((item) => ({
    ...item,
    organizationId: "org",
    projectId: PROJECT,
    screen: "S-04",
  }));
  const inserted: Record<string, unknown>[] = [];
  const updated: Record<string, unknown>[] = [];
  const db = {
    select: vi.fn(async (_table: unknown, query?: { where?: Record<string, unknown> }) =>
      rows.filter((item) =>
        Object.entries(query?.where ?? {}).every(([key, value]) => item[key] === value),
      ),
    ),
    insert: vi.fn(async (_table: unknown, values: Record<string, unknown>) => {
      const stored = {
        id: "3f2e1d0c-9b8a-4c7d-8e6f-5a4b3c2d1e0f",
        createdAt: new Date("2027-02-12T09:00:00.000Z"),
        parentId: null,
        ...values,
      };
      inserted.push(stored);
      rows.push(stored);
      return stored;
    }),
    update: vi.fn(async (_table: unknown, where: unknown, changes: Record<string, unknown>) => {
      updated.push({ where, changes });
      return [];
    }),
  };
  const call = vi.fn(async (operation: string) => {
    if (operation === "design.clientScreens") {
      return {
        shared: true,
        validatesOn: ["phone", "desktop"],
        canValidate: !options.team,
        journeys: [
          {
            screens: [
              {
                id: "S-04",
                title: "Choix du créneau",
                purpose: "",
                state: options.state ?? "to_validate",
              },
            ],
          },
        ],
      };
    }
    if (operation === "design.screens") {
      return { screens: [{ id: "S-04", title: "Choix du créneau" }] };
    }
    throw new Error(`Unexpected ${operation}`);
  });
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    spaceId: options.team ? "team-space" : "client-space",
    actor: { kind: "person", userId: options.team ? LEA : MARIE },
    can: async (permission: string) =>
      permission === "design.write" || permission === "team.members" ? options.team === true : true,
    call,
    emit,
    db: { unscoped: () => db },
    people: {
      names: async () =>
        new Map([
          [MARIE, "Marie Lefèvre"],
          [LEA, "Léa Martin"],
        ]),
      organizationName: async () => "Atelier Lumière",
      notify,
    },
    spec: {
      list: async (kind: string) => {
        if (kind === "mockups.mockup") {
          return [
            {
              key: "S-04",
              version: 4,
              data: {
                screen: "S-04",
                revision: 3,
                supports: ["phone", "desktop"],
                drawnBy: { kind: "agent", name: "Claude Code" },
                at: "2027-02-05T10:00:00.000Z",
              },
            },
          ];
        }
        if (kind === "mockups.document") {
          return [
            { key: "S-04/phone", version: 1, data: { html: S04_PHONE } },
            { key: "S-04/desktop", version: 1, data: { html: S04_DESKTOP } },
          ];
        }
        return [];
      },
    },
  } as unknown as OperationContext;
  return { ctx, notify, emit, inserted, updated, call };
}

describe("mockups.comment: Marie pins a word (KO-809, board FinMarieEcran)", () => {
  const word = {
    ...screen,
    revision: 3,
    support: "phone" as const,
    element: "cta",
    text: " Plus clair ? ",
  };

  it("pins it on the button, numbered, and tells the team", async () => {
    const { ctx, inserted, notify, emit } = contextOf();
    const out = await runOperation(pinComment, word, ctx);
    expect(out.number).toBe(1);
    expect(inserted[0]).toMatchObject({
      spaceId: "client-space",
      revision: 3,
      kind: "word",
      support: "phone",
      elementKey: "cta",
      point: null,
      authorId: MARIE,
      text: "Plus clair ?",
    });
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        to: { holding: "design.write" },
        app: "mockups",
        path: "/screen/S-04",
        message: expect.objectContaining({ key: "mockups.notice.commented" }),
      }),
    );
    expect(emit).toHaveBeenCalledWith("mockups.commentsChanged", expect.anything());
  });

  it("pins it on a point where no element is", async () => {
    const { ctx, inserted } = contextOf();
    const { element: _, ...rest } = word;
    await runOperation(pinComment, { ...rest, point: { x: 120, y: 600 } }, ctx);
    expect(inserted[0]).toMatchObject({ elementKey: null, point: { x: 120, y: 600 } });
  });

  it("refuses an element the page does not draw, both or neither place, an empty word", async () => {
    await expect(
      runOperation(pinComment, { ...word, element: "nowhere" }, contextOf().ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.noElement" });
    await expect(
      runOperation(pinComment, { ...word, point: { x: 1, y: 1 } }, contextOf().ctx),
    ).rejects.toThrow();
    await expect(
      runOperation(pinComment, { ...word, text: "  " }, contextOf().ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.commentEmpty" });
  });

  it("refuses a newer revision, a validated screen, and the team", async () => {
    await expect(
      runOperation(pinComment, { ...word, revision: 2 }, contextOf().ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.screenChanged" });
    await expect(
      runOperation(pinComment, word, contextOf({ state: "validated" }).ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.commentClosed" });
    await expect(
      runOperation(pinComment, word, contextOf({ team: true }).ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.clientOnly" });
  });
});

describe("mockups.comments: the threads, for the team and for her (KO-809, board FinMaquettesAvis)", () => {
  const rows = [
    row({ id: WORD_ID, revision: 2 }),
    row({
      id: "6c5b4a39-2817-4f6e-9d5c-4b3a29180f7e",
      parentId: WORD_ID,
      authorId: LEA,
      text: "Bonne idée, je le change.",
      createdAt: new Date("2027-02-12T08:30:00.000Z"),
    }),
  ];

  it("gives the team pin 1 on the button with Léa's answer, followed to revision 3", async () => {
    const out = await runOperation(listComments, screen, contextOf({ team: true, rows }).ctx);
    expect(out.revision).toBe(3);
    expect(out.canAnswer).toBe(true);
    expect(out.canPin).toBe(false);
    expect(out.threads).toHaveLength(1);
    expect(out.threads[0]).toMatchObject({
      number: 1,
      support: "phone",
      element: "cta",
      current: true,
      author: "Marie Lefèvre",
      mine: false,
      resolved: null,
      replies: [{ author: "Léa Martin", text: "Bonne idée, je le change." }],
    });
  });

  it("gives her the same thread, her word hers, and that she may pin another", async () => {
    const out = await runOperation(listComments, screen, contextOf({ rows }).ctx);
    expect(out.canPin).toBe(true);
    expect(out.canAnswer).toBe(false);
    expect(out.threads[0]?.mine).toBe(true);
  });
});

describe("mockups.reply and mockups.resolveComment: the team answers (KO-809)", () => {
  const rows = [row({ id: WORD_ID })];

  it("answers her word and tells her, only her", async () => {
    const { ctx, inserted, notify } = contextOf({ team: true, rows });
    const out = await runOperation(
      replyComment,
      { projectId: PROJECT, commentId: WORD_ID, text: "Bonne idée" },
      ctx,
    );
    expect(out.screen).toBe("S-04");
    expect(inserted[0]).toMatchObject({ parentId: WORD_ID, authorId: LEA, spaceId: "team-space" });
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        to: { holding: "design.validate", userIds: [MARIE] },
        app: "idea",
        path: "/design/ecrans/S-04",
        message: expect.objectContaining({
          key: "mockups.notice.replied",
          params: expect.objectContaining({ person: "Léa", title: "Choix du créneau" }),
        }),
      }),
    );
  });

  it("refuses an answer to an answer or to nothing", async () => {
    await expect(
      runOperation(
        replyComment,
        { projectId: PROJECT, commentId: "11111111-2222-4333-8444-555555555555", text: "x" },
        contextOf({ team: true, rows }).ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "mockups.error.noComment" });
  });

  it("resolves a thread, then opens it again", async () => {
    const first = contextOf({ team: true, rows });
    const out = await runOperation(
      resolveComment,
      { projectId: PROJECT, commentId: WORD_ID },
      first.ctx,
    );
    expect(out).toMatchObject({ resolved: true, changed: true });
    expect(first.updated[0]?.changes).toMatchObject({ resolvedBy: LEA });
    const resolved = [row({ id: WORD_ID, resolvedAt: new Date(), resolvedBy: LEA })];
    const again = await runOperation(
      resolveComment,
      { projectId: PROJECT, commentId: WORD_ID, resolved: false },
      contextOf({ team: true, rows: resolved }).ctx,
    );
    expect(again).toMatchObject({ resolved: false, changed: true });
    const same = await runOperation(
      resolveComment,
      { projectId: PROJECT, commentId: WORD_ID, resolved: true },
      contextOf({ team: true, rows: resolved }).ctx,
    );
    expect(same.changed).toBe(false);
  });
});
