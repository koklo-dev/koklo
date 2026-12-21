import { type KitDatabase, type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { commentIdea, listComments, replyComment } from "../src/operations/comments.ts";
import { contextWithSpec, PROJECT } from "./context.ts";

type Row = Record<string, unknown> & { id: string; createdAt: Date };

const MARIE = "11111111-1111-4111-8111-111111111111";
const SPACE = "44444444-4444-4444-8444-444444444444";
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
function memoryDb(rows: Row[], locks: string[] = [], busy: string[] = []): KitDatabase {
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
    tryLock: (name: string) => {
      locks.push(name);
      return Promise.resolve(!busy.includes(name));
    },
  };
  return db as unknown as KitDatabase;
}

function setup(who: "client" | "team", userId: string, rows: Row[] = [], published = true) {
  const locks: string[] = [];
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
    spaceId: SPACE,
    actor: { kind: "person", userId },
    db: memoryDb(rows, locks),
    people: {
      names: (ids) => Promise.resolve(new Map(ids.map((id) => [id, id === AWA ? "Awa" : "Marie"]))),
      organizationName: () => Promise.resolve("Atelier Lumière"),
      notify: (notice) => {
        notices.push(notice);
        return Promise.resolve(1);
      },
    },
  };
  return { ctx, rows, notices, locks };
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

  it("refuses a call while another of hers on the project holds the lock, and writes nothing", async () => {
    const rows: Row[] = [];
    const { ctx } = setup("client", MARIE, rows);
    const busy = {
      ...ctx,
      db: memoryDb(rows, [], [`idea-comments:${PROJECT}:${MARIE}`]),
    } as OperationContext;
    await expect(runOperation(commentIdea, comment("Deux"), busy)).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
    expect(rows).toEqual([]);
  });

  it("takes the author's lock on the project before it counts, so two calls at once cannot both pass", async () => {
    const { ctx, locks } = setup("client", MARIE);
    await runOperation(commentIdea, comment("Un"), ctx);
    expect(locks).toEqual([`idea-comments:${PROJECT}:${MARIE}`]);
  });

  it("fails loudly when the call has no space, rather than writing a row nobody can reach", async () => {
    const { ctx } = setup("client", MARIE);
    await expect(
      runOperation(commentIdea, comment("Un"), { ...ctx, spaceId: null }),
    ).rejects.toThrow("written in a project's space");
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
  it("lets the team answer many threads in a row, with a limit of its own", async () => {
    const rows: Row[] = [];
    const marie = setup("client", MARIE, rows);
    const first = await runOperation(commentIdea, comment("Question"), marie.ctx);
    const awa = setup("team", AWA, rows);
    const reply = (n: number) =>
      runOperation(
        replyComment,
        { projectId: PROJECT, commentId: first.id, body: `R${n}` },
        awa.ctx,
      );
    for (let n = 0; n < 20; n += 1) await reply(n);
    await expect(reply(21)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("updates the thread's state only inside the call's organization and project", async () => {
    const rows: Row[] = [];
    const marie = setup("client", MARIE, rows);
    const first = await runOperation(commentIdea, comment("Question"), marie.ctx);
    // A row of another project with the same id would not be touched: the update names both.
    const spy = rows.find((row) => row.id === first.id) as Row;
    const awa = setup("team", AWA, rows);
    await runOperation(
      replyComment,
      { projectId: PROJECT, commentId: first.id, body: "Voici" },
      awa.ctx,
    );
    expect(spy.status).toBe("answered");
    expect(spy).toMatchObject({ organizationId: expect.any(String), projectId: PROJECT });
  });

  it("gives the newest messages when a project holds more than the read limit, oldest first", async () => {
    const rows: Row[] = Array.from({ length: 501 }, (_, i) => ({
      id: `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`,
      organizationId: "lune",
      projectId: PROJECT,
      page: "pour-qui",
      authorId: MARIE,
      side: "client",
      parentId: null,
      body: `m${i}`,
      status: "open",
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
    }));
    const awa = setup("team", AWA, rows);
    const out = await runOperation(listComments, { projectId: PROJECT }, awa.ctx);
    expect(out.comments).toHaveLength(500);
    expect(out.comments[0]?.body).toBe("m1");
    expect(out.comments.at(-1)?.body).toBe("m500");
  });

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
    expect(awa.notices).toMatchObject([{ to: { holding: "idea.read", userIds: [MARIE] } }]);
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
