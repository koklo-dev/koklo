import { type KitDatabase, type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { commentIdea, listComments, replyComment } from "../src/operations/comments.ts";
import { contextWithSpec, PROJECT } from "./context.ts";

type Row = Record<string, unknown> & { id: string; createdAt: Date };

const MARIE = "11111111-1111-4111-8111-111111111111";
const AWA = "22222222-2222-4222-8222-222222222222";
const frozen = {
  number: 1,
  publishedAt: "2026-02-02T10:00:00.000Z",
  pages: [
    { id: "besoin", version: 1, contentMd: "A" },
    { id: "pour-qui", version: 1, contentMd: "B" },
  ],
};

/** The comments table in memory: equality and `in` filters, newest-first ordering, a limit. */
function memoryDb(rows: Row[]): KitDatabase {
  let next = 0;
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, wanted]) =>
      Array.isArray(wanted) ? wanted.includes(row[key]) : row[key] === wanted,
    );
  const db = {
    select: (
      _table: unknown,
      query: {
        where?: Record<string, unknown>;
        orderBy?: { direction?: string }[];
        limit?: number;
      } = {},
    ) => {
      let found = rows.filter((row) => matches(row, query.where ?? {}));
      if (query.orderBy?.[0]?.direction === "desc") {
        found = [...found].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      }
      return Promise.resolve(found.slice(0, query.limit ?? 1000));
    },
    insert: (_table: unknown, values: Record<string, unknown>) => {
      next += 1;
      const row = {
        parentId: null,
        spaceId: null,
        ...values,
        id: `00000000-0000-4000-8000-${String(next).padStart(12, "0")}`,
        createdAt: new Date(),
      } as Row;
      rows.push(row);
      return Promise.resolve(row);
    },
    update: (_table: unknown, where: Record<string, unknown>, changes: Record<string, unknown>) => {
      const hit = rows.filter((row) => matches(row, where));
      for (const row of hit) Object.assign(row, changes);
      return Promise.resolve(hit);
    },
    transaction: (work: (inner: KitDatabase) => Promise<unknown>) => work(db as never),
    unscoped: () => db,
  };
  return db as unknown as KitDatabase;
}

function setup(who: "client" | "team", userId: string, rows: Row[] = [], published = true) {
  const { ctx: base } = contextWithSpec(
    {},
    {
      versions: published ? [frozen] : [],
      can: (permission) =>
        who === "team" ? permission !== "idea.comment" : permission === "idea.comment",
    },
  );
  const notices: unknown[] = [];
  const ctx: OperationContext = {
    ...base,
    actor: { kind: "person", userId },
    db: memoryDb(rows),
    people: {
      names: (ids) => Promise.resolve(new Map(ids.map((id) => [id, id === AWA ? "Awa" : "Marie"]))),
      organizationName: () => Promise.resolve("Atelier Lumière"),
      notify: (notice) => {
        notices.push(notice);
        return Promise.resolve(1);
      },
    },
  };
  return { ctx, rows, notices };
}

const comment = (body: string, extra: Record<string, unknown> = {}) => ({
  projectId: PROJECT,
  page: "pour-qui" as const,
  body,
  ...extra,
});

describe("idea.comment", () => {
  it("stores the comment for the team and tells the team, not a named person", async () => {
    const { ctx, rows, notices } = setup("client", MARIE);
    const out = await runOperation(commentIdea, comment("  Bonjour\r\nla suite  "), ctx);
    expect(out.status).toBe("open");
    expect(rows).toMatchObject([{ authorId: MARIE, side: "client", body: "Bonjour\nla suite" }]);
    expect(notices).toMatchObject([{ to: { holding: "idea.write" }, app: "idea" }]);
  });

  it("refuses the agency, an empty text, an unpublished idea and an unshared page", async () => {
    await expect(
      runOperation(commentIdea, comment("Salut"), setup("team", AWA).ctx),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      runOperation(commentIdea, comment("   "), setup("client", MARIE).ctx),
    ).rejects.toMatchObject({ code: "INVALID" });
    await expect(
      runOperation(commentIdea, comment("Salut"), setup("client", MARIE, [], false).ctx),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      runOperation(
        commentIdea,
        comment("Salut", { page: "perimetre" }),
        setup("client", MARIE).ctx,
      ),
    ).rejects.toThrow();
    await expect(
      runOperation(
        commentIdea,
        comment("Salut", { page: "objectifs" }),
        setup("client", MARIE).ctx,
      ),
    ).rejects.toMatchObject({ code: "INVALID" });
  });

  it("reopens her own thread on a follow-up, and refuses someone else's", async () => {
    const { ctx, rows } = setup("client", MARIE);
    const first = await runOperation(commentIdea, comment("Premier"), ctx);
    await runOperation(
      replyComment,
      { projectId: PROJECT, commentId: first.id, body: "Reçu" },
      {
        ...ctx,
        can: (permission) => Promise.resolve(permission !== "idea.comment"),
        actor: { kind: "person", userId: AWA },
      },
    );
    expect(rows[0]?.status).toBe("answered");
    await runOperation(commentIdea, comment("Suite", { inReplyTo: first.id }), ctx);
    expect(rows[0]?.status).toBe("open");
    const other = setup("client", "33333333-3333-4333-8333-333333333333", rows).ctx;
    await expect(
      runOperation(commentIdea, comment("Intrus", { inReplyTo: first.id }), other),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("stops a sixth comment in ten minutes", async () => {
    const { ctx } = setup("client", MARIE);
    for (let i = 0; i < 5; i += 1) await runOperation(commentIdea, comment(`Texte ${i}`), ctx);
    await expect(runOperation(commentIdea, comment("Encore"), ctx)).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });
});

describe("idea.replyComment and idea.comments", () => {
  it("signs the answer with the name, tells the author, and shows the client only her own threads", async () => {
    const rows: Row[] = [];
    const marie = setup("client", MARIE, rows);
    const first = await runOperation(commentIdea, comment("Question"), marie.ctx);
    await runOperation(
      commentIdea,
      comment("Autre page", { page: "besoin" }),
      setup("client", "33333333-3333-4333-8333-333333333333", rows).ctx,
    );
    const awa = setup("team", AWA, rows);
    await runOperation(
      replyComment,
      { projectId: PROJECT, commentId: first.id, body: "Voici" },
      awa.ctx,
    );
    expect(awa.notices).toMatchObject([{ to: { userIds: [MARIE] } }]);
    const mine = await runOperation(listComments, { projectId: PROJECT }, marie.ctx);
    expect(mine.comments.map((c) => [c.body, c.side, c.author, c.mine])).toEqual([
      ["Question", "client", "Marie", true],
      ["Voici", "team", "Awa", false],
    ]);
    expect(mine).toMatchObject({ agency: "Atelier Lumière", canComment: true, canReply: false });
    const team = await runOperation(listComments, { projectId: PROJECT, page: "besoin" }, awa.ctx);
    expect(team.comments.map((c) => c.body)).toEqual(["Autre page"]);
    expect(team.canReply).toBe(true);
  });

  it("does not answer a team message as if it were a client's comment", async () => {
    const rows: Row[] = [];
    const marie = setup("client", MARIE, rows);
    const first = await runOperation(commentIdea, comment("Question"), marie.ctx);
    const awa = setup("team", AWA, rows);
    const reply = await runOperation(
      replyComment,
      { projectId: PROJECT, commentId: first.id, body: "R1" },
      awa.ctx,
    );
    const again = await runOperation(
      replyComment,
      { projectId: PROJECT, commentId: reply.id, body: "R2" },
      awa.ctx,
    );
    expect(rows.find((row) => row.id === again.id)?.parentId).toBe(first.id);
    await expect(
      runOperation(
        replyComment,
        { projectId: PROJECT, commentId: "99999999-9999-4999-8999-999999999999", body: "X" },
        awa.ctx,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
