import { type AddressInfo, createServer } from "node:net";
import { serve } from "@hono/node-server";
import {
  coreActivity,
  coreNotifications,
  coreRoleGrants,
  coreShares,
  coreSpaces,
  type Database,
  projects,
} from "@koklo/db";
import { idea, ideaMessages } from "@koklo/idea";
import { clientSpace, productSpace } from "@koklo/kit";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { loadModules } from "../src/modules.ts";
import { buildOrganizationArchive, buildPersonArchive } from "../src/privacy/archive.ts";
import { erasePerson } from "../src/privacy/erase.ts";
import { createSpace, defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * The client reads the idea and comments on it (KO-307), on the app's real wiring over Postgres. Agence Lune: Awa
 * (Owner) and Léa (Designer) are the team; Marie (Client) and Paul (Viewer) are in Salon Lumière's space, which holds the
 * site; Léo (Client) is in another company's space, which holds nothing; Bob is in another organization.
 */

let db: Database;
let pool: pg.Pool;
let base: string;
let stop: () => Promise<void>;
const clients: Client[] = [];
const people: Record<string, Actor> = {};
const byHeader = (request: Request) => people[request.headers.get("x-test-user") ?? ""];

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase([idea]));
  const built = harness(db, {
    as: byHeader,
    modules: loadModules([idea]),
    messages: [ideaMessages],
  });
  const port = await freePort();
  const server = serve({ fetch: built.app.fetch, port });
  base = `http://127.0.0.1:${port}`;
  stop = () => new Promise((resolve) => server.close(() => resolve()));
  for (const key of Object.keys(people)) delete people[key];
});

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close().catch(() => undefined);
  await stop();
});

afterAll(async () => {
  await pool?.end();
});

type Failure = { code: string | undefined; key: string | undefined };

/** A call on the screen's door: the operation's output, or the failure's code and message key. */
async function call<Out = unknown>(
  user: string,
  operation: string,
  input: Record<string, unknown>,
): Promise<Out & Partial<Failure>> {
  const response = await fetch(`${base}/rpc/${operation.replace(".", "/")}`, {
    method: "POST",
    headers: { "x-test-user": user, "content-type": "application/json" },
    body: JSON.stringify({ json: input }),
  });
  const body = (await response.json()) as { json: Record<string, unknown> };
  if (response.ok) return body.json as Out & Partial<Failure>;
  return {
    code: body.json.code,
    key: (body.json.data as { key?: string } | undefined)?.key,
  } as Out & Partial<Failure>;
}

interface Comment {
  id: string;
  parentId: string | null;
  page: string;
  body: string;
  side: "client" | "team";
  status: "open" | "answered";
  mine: boolean;
  author: string | null;
}
interface Comments {
  comments: Comment[];
  agency: string;
  canComment: boolean;
  canReply: boolean;
}

function person(id: string, organizationId = "lune"): Actor {
  return {
    id,
    name: id,
    email: `${id}@example.com`,
    image: null,
    organizationId,
    role: null,
  };
}

async function world() {
  await seedMember(db, { id: "awa", name: "Awa Diallo" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "lea", name: "Léa Martin" }, { id: "lune", role: "designer" });
  await seedMember(db, { id: "marie", name: "Marie Lefèvre" }, { id: "lune", role: "client" });
  await seedMember(db, { id: "paul", name: "Paul Roy" }, { id: "lune", role: "business" });
  await seedMember(db, { id: "leo", name: "Léo" }, { id: "lune", role: "client" });
  await seedMember(db, { id: "bob", name: "Bob" }, { id: "other", role: "owner" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "awa");
  const salon = await createSpace(db, { organizationId: "lune", template: clientSpace });
  const ailleurs = await createSpace(db, { organizationId: "lune", template: clientSpace });
  await grantLegacyRole(db, { organizationId: "lune", userId: "awa", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lune", userId: "lea", role: "designer" });
  const grant = (userId: string, scopeId: string, role: string) =>
    db.insert(coreRoleGrants).values({
      organizationId: "lune",
      userId,
      scope: "space",
      scopeId,
      role,
    });
  await grant("marie", salon.id, "client");
  await grant("paul", salon.id, "viewer");
  await grant("leo", ailleurs.id, "client");
  const made = async (name: string, shareWith: string | null) => {
    const [row] = await db
      .insert(projects)
      .values({
        organizationId: "lune",
        spaceId: product.id,
        name,
        repoOwner: "lune",
        repoName: name,
      })
      .returning();
    if (!row) throw new Error("project");
    if (shareWith) {
      await db.insert(coreShares).values({
        organizationId: "lune",
        resourceKind: "project",
        resourceId: row.id,
        fromSpaceId: product.id,
        toSpaceId: shareWith,
      });
    }
    return row.id;
  };
  const site = await made("site-salon", salon.id);
  const autre = await made("autre-site", ailleurs.id);
  for (const id of ["awa", "lea", "marie", "paul", "leo"]) people[id] = person(id);
  people.bob = person("bob", "other");
  return { site, autre, product, salon };
}

/** The team wrote the three pages and published the idea. */
async function published(projectId: string) {
  for (const [page, text] of [
    ["besoin", "Réserver en ligne."],
    ["pour-qui", "Les clientes du salon."],
    ["objectifs", "Moitié moins de rendez-vous manqués."],
    ["perimetre", "Pas de boutique."],
  ] as const) {
    const saved = await call("awa", "idea.updatePage", {
      projectId,
      page,
      contentMd: text,
      baseVersion: null,
    });
    expect(saved.code).toBeUndefined();
  }
  expect((await call("awa", "idea.publish", { projectId })).code).toBeUndefined();
}

const comment = (projectId: string, body: string, extra: Record<string, unknown> = {}) =>
  call<{ id: string; status: string }>("marie", "idea.comment", {
    projectId,
    page: "pour-qui",
    body,
    ...extra,
  });

const bellOf = async (userId: string) =>
  (await db.select().from(coreNotifications).where(eq(coreNotifications.userId, userId))).filter(
    (row) => row.messageKey.startsWith("idea."),
  );

describe("idea.comment (KO-307)", () => {
  it("stores the client's comment on a published page, tells the whole team, and logs it", async () => {
    const { site, product } = await world();
    await published(site);
    const sent = await comment(site, "On a aussi des clients hommes.");
    expect(sent).toMatchObject({ status: "open" });
    const read = await call<Comments>("marie", "idea.comments", { projectId: site });
    expect(read).toMatchObject({ agency: "lune", canComment: true, canReply: false });
    expect(read.comments).toMatchObject([
      {
        page: "pour-qui",
        body: "On a aussi des clients hommes.",
        side: "client",
        status: "open",
        mine: true,
        author: "Marie Lefèvre",
      },
    ]);
    // The row lives in the project's space, not in hers.
    const rows = await db.execute(
      `select space_id, author_id, organization_id from idea_comments` as never,
    );
    expect(rows.rows).toEqual([
      { space_id: product.id, author_id: "marie", organization_id: "lune" },
    ]);
    // The team as a whole is told, in the bell, with keys and no comment text; she is not told about her own.
    for (const who of ["awa", "lea"]) {
      expect(await bellOf(who)).toMatchObject([
        {
          messageKey: "idea.notification.commented",
          messageParams: { person: "Marie Lefèvre", named: "yes", page: "pourQui" },
          app: "idea",
          path: "/pour-qui",
          projectId: site,
        },
      ]);
    }
    expect(await bellOf("marie")).toEqual([]);
    expect(JSON.stringify(await db.select().from(coreNotifications))).not.toContain(
      "clients hommes",
    );
    expect(
      (await db.select().from(coreActivity)).filter(
        (row) => row.messageKey === "idea.log.commented",
      ),
    ).toHaveLength(1);
  });

  it("stores markup as plain text and returns it as it was written", async () => {
    const { site } = await world();
    await published(site);
    const xss = `<img src=x onerror="alert(1)"><script>alert(2)</script> & "quotes"\n\nsecond line`;
    expect((await comment(site, xss)).code).toBeUndefined();
    const rows = await db.execute(`select body from idea_comments` as never);
    expect(rows.rows).toEqual([{ body: xss }]);
    const read = await call<Comments>("awa", "idea.comments", { projectId: site });
    expect(read.comments[0]?.body).toBe(xss);
  });

  it("refuses an empty, a blank and an over-long comment, and drops control characters", async () => {
    const { site } = await world();
    await published(site);
    expect((await comment(site, "   \n ")).key).toBe("idea.error.commentEmpty");
    expect((await comment(site, "x".repeat(2001))).key).toBe("kit.error.invalidInput");
    expect((await comment(site, "x".repeat(2000))).code).toBeUndefined();
    await comment(site, "a\u0000b\u001b[31mc");
    const rows = await db.execute(`select body from idea_comments order by created_at` as never);
    expect(rows.rows.at(-1)).toEqual({ body: "ab[31mc" });
  });

  it("refuses before the idea is published, and a page that was not shared", async () => {
    const { site } = await world();
    expect((await comment(site, "Trop tôt")).key).toBe("idea.error.notPublished");
    await published(site);
    for (const page of ["perimetre", "concurrence"]) {
      const refused = await call("marie", "idea.comment", { projectId: site, page, body: "Non" });
      expect(refused.code).toBe("BAD_REQUEST");
    }
    const dismissed = await call("awa", "idea.dismissPage", { projectId: site, page: "objectifs" });
    expect(dismissed.code).toBeUndefined();
    // Dismissed after publication: the frozen idea still holds the page, so it can still be commented.
    expect(
      (await call("marie", "idea.comment", { projectId: site, page: "objectifs", body: "Ok" }))
        .code,
    ).toBeUndefined();
  });

  it("gives the comment to nobody but the client: the agency and the Viewer are refused", async () => {
    const { site } = await world();
    await published(site);
    for (const who of ["awa", "lea", "paul"]) {
      const refused = await call(who, "idea.comment", {
        projectId: site,
        page: "pour-qui",
        body: "Au nom de Marie",
      });
      expect(refused.code).toBe("FORBIDDEN");
    }
    const viewer = await call<Comments>("paul", "idea.comments", { projectId: site });
    expect(viewer).toMatchObject({ comments: [], canComment: false, canReply: false });
    expect((await db.execute(`select id from idea_comments` as never)).rows).toEqual([]);
    expect(await bellOf("awa")).toEqual([]);
  });

  it("keeps a client to her own project: another project, another company and another organization", async () => {
    const { site, autre } = await world();
    await published(site);
    await published(autre);
    const input = { page: "pour-qui", body: "Hors de ma portée" };
    // A project that is not shared with her space does not exist for her.
    expect((await call("marie", "idea.comment", { projectId: autre, ...input })).code).toBe(
      "NOT_FOUND",
    );
    // Another company's client cannot read or write on the site.
    expect((await call("leo", "idea.comment", { projectId: site, ...input })).code).toBe(
      "NOT_FOUND",
    );
    expect((await call("leo", "idea.comments", { projectId: site })).code).toBe("NOT_FOUND");
    // Another organization sees nothing of Lune.
    expect((await call("bob", "idea.comment", { projectId: site, ...input })).code).toBe(
      "NOT_FOUND",
    );
    expect((await call("bob", "idea.comments", { projectId: site })).code).toBe("NOT_FOUND");
    expect(
      (
        await call("bob", "idea.replyComment", {
          projectId: site,
          commentId: crypto.randomUUID(),
          body: "x",
        })
      ).code,
    ).toBe("NOT_FOUND");
    expect((await db.execute(`select id from idea_comments` as never)).rows).toEqual([]);
  });

  it("limits a person to 5 comments in 10 minutes on a project, with the time to wait", async () => {
    const { site } = await world();
    await published(site);
    for (let count = 1; count <= 5; count++) {
      expect((await comment(site, `Commentaire ${count}`)).code).toBeUndefined();
    }
    const refused = await comment(site, "Un de trop");
    expect(refused.code).toBe("TOO_MANY_REQUESTS");
    expect(refused.key).toBe("idea.error.commentRate");
    expect((await db.execute(`select id from idea_comments` as never)).rows).toHaveLength(5);
    // Her time is hers: the team's replies are counted on their own.
    const read = await call<Comments>("awa", "idea.comments", { projectId: site });
    const root = read.comments[0];
    expect(
      (
        await call("awa", "idea.replyComment", {
          projectId: site,
          commentId: root?.id,
          body: "Oui",
        })
      ).code,
    ).toBeUndefined();
    // Ten minutes later she may write again.
    await db.execute(
      `update idea_comments set created_at = created_at - interval '11 minutes'` as never,
    );
    expect((await comment(site, "Plus tard")).code).toBeUndefined();
  });
});

describe("idea.replyComment (KO-307)", () => {
  it("signs the answer with the display name, shows it only in her thread, and tells her", async () => {
    const { site } = await world();
    await published(site);
    const { id } = await comment(site, "Et les hommes ?");
    const answered = await call<{ status: string }>("awa", "idea.replyComment", {
      projectId: site,
      commentId: id,
      body: "Bien vu, on l’ajoute.",
    });
    expect(answered.status).toBe("answered");
    const read = await call<Comments>("marie", "idea.comments", { projectId: site });
    expect(read.comments.map((c) => [c.side, c.status, c.mine, c.author, c.body])).toEqual([
      ["client", "answered", true, "Marie Lefèvre", "Et les hommes ?"],
      ["team", "answered", false, "Awa Diallo", "Bien vu, on l’ajoute."],
    ]);
    // Never an address, whoever reads.
    expect(JSON.stringify(read)).not.toContain("@");
    expect(read.comments[1]?.parentId).toBe(id);
    expect(await bellOf("marie")).toMatchObject([
      {
        messageKey: "idea.notification.answered",
        messageParams: { person: "Awa Diallo", named: "yes", page: "pourQui" },
        app: "idea",
        path: "/pour-qui",
      },
    ]);
    // Awa is not told about her own answer; Léa, who did not answer, is not told either (nothing was asked of her).
    expect((await bellOf("awa")).map((row) => row.messageKey)).toEqual([
      "idea.notification.commented",
    ]);
    // A second answer from Léa goes to the same thread, signed with her name.
    await call("lea", "idea.replyComment", {
      projectId: site,
      commentId: id,
      body: "Je m’en occupe.",
    });
    const again = await call<Comments>("marie", "idea.comments", { projectId: site });
    expect(again.comments.map((c) => c.author)).toEqual([
      "Marie Lefèvre",
      "Awa Diallo",
      "Léa Martin",
    ]);
  });

  it("reopens the thread when the client writes again, and answers go to the thread", async () => {
    const { site } = await world();
    await published(site);
    const { id } = await comment(site, "Première");
    await call("awa", "idea.replyComment", { projectId: site, commentId: id, body: "Réponse" });
    const follow = await comment(site, "Merci, et aussi…", { inReplyTo: id });
    expect(follow).toMatchObject({ status: "open" });
    const read = await call<Comments>("awa", "idea.comments", { projectId: site });
    expect(read.comments.find((c) => c.id === id)?.status).toBe("open");
    expect(read.comments.map((c) => c.parentId)).toEqual([null, id, id]);
    // Another client of her company cannot continue her thread, and the team cannot speak as her in it.
    await seedMember(db, { id: "nina", name: "Nina" }, { id: "lune", role: "client" });
    const [salon] = await db.select().from(coreSpaces).where(eq(coreSpaces.name, "Salon Lumière"));
    await db.insert(coreRoleGrants).values({
      organizationId: "lune",
      userId: "nina",
      scope: "space",
      scopeId: (await db.select().from(coreShares))[0]?.toSpaceId ?? salon?.id ?? "",
      role: "client",
    });
    people.nina = person("nina");
    const stolen = await call("nina", "idea.comment", {
      projectId: site,
      page: "pour-qui",
      body: "Dans son fil",
      inReplyTo: id,
    });
    expect(stolen.code).toBe("NOT_FOUND");
  });

  it("is the agency's: the client and the Viewer cannot answer, and a thread of another project is unknown", async () => {
    const { site, autre } = await world();
    await published(site);
    const { id } = await comment(site, "Question");
    for (const who of ["marie", "paul"]) {
      expect(
        (await call(who, "idea.replyComment", { projectId: site, commentId: id, body: "Moi" }))
          .code,
      ).toBe("FORBIDDEN");
    }
    // The comment's id with another project's id: not found, nothing written.
    expect(
      (
        await call("awa", "idea.replyComment", {
          projectId: autre,
          commentId: id,
          body: "Ailleurs",
        })
      ).code,
    ).toBe("NOT_FOUND");
    expect((await db.execute(`select id from idea_comments` as never)).rows).toHaveLength(1);
  });

  it("shows a client only her own threads, and the team all of them", async () => {
    const { site, salon } = await world();
    await published(site);
    // A second client of the same company writes too.
    await seedMember(db, { id: "nina", name: "Nina" }, { id: "lune", role: "client" });
    await db.insert(coreRoleGrants).values({
      organizationId: "lune",
      userId: "nina",
      scope: "space",
      scopeId: salon.id,
      role: "client",
    });
    people.nina = person("nina");
    await comment(site, "Celui de Marie");
    await call("nina", "idea.comment", { projectId: site, page: "besoin", body: "Celui de Nina" });
    const mine = await call<Comments>("marie", "idea.comments", { projectId: site });
    expect(mine.comments.map((c) => c.body)).toEqual(["Celui de Marie"]);
    const hers = await call<Comments>("nina", "idea.comments", { projectId: site });
    expect(hers.comments.map((c) => c.body)).toEqual(["Celui de Nina"]);
    const team = await call<Comments>("lea", "idea.comments", { projectId: site });
    expect(team.comments.map((c) => c.body)).toEqual(["Celui de Marie", "Celui de Nina"]);
    // A page filter keeps to the page.
    const onPage = await call<Comments>("lea", "idea.comments", {
      projectId: site,
      page: "besoin",
    });
    expect(onPage.comments.map((c) => c.body)).toEqual(["Celui de Nina"]);
  });
});

describe("the doors (KO-307)", () => {
  async function tokenOf(user: string): Promise<string> {
    return (await call<{ token: string }>(user, "agents.createToken", { name: `${user}'s agent` }))
      .token;
  }
  async function agent(user: string): Promise<Client> {
    const client = new Client({ name: "test-agent", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${await tokenOf(user)}` } },
      }),
    );
    clients.push(client);
    return client;
  }
  const tool = async (client: Client, name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as CallToolResult;

  it("never lets an agent of the agency comment for the client", async () => {
    const { site } = await world();
    await published(site);
    for (const who of ["awa", "lea"]) {
      const result = await tool(await agent(who), "idea_comment", {
        projectId: site,
        page: "pour-qui",
        body: "Au nom de Marie",
      });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.structuredContent ?? {})).not.toContain("pending");
    }
    expect((await db.execute(`select id from idea_comments` as never)).rows).toEqual([]);
  });

  it("asks the client to confirm before her agent comments or the team's agent answers", async () => {
    const { site } = await world();
    await published(site);
    const hers = await agent("marie");
    const input = { projectId: site, page: "pour-qui", body: "Via mon agent" };
    const asked = await tool(hers, "idea_comment", input);
    expect(asked.structuredContent).toMatchObject({ confirmation: { status: "pending" } });
    expect((await db.execute(`select id from idea_comments` as never)).rows).toEqual([]);
    const { confirmation } = asked.structuredContent as { confirmation: { id: string } };
    await call("marie", "agents.approveConfirmation", { confirmationId: confirmation.id });
    expect((await tool(hers, "idea_comment", input)).isError).toBeFalsy();
    expect((await db.execute(`select id from idea_comments` as never)).rows).toHaveLength(1);

    const root = (await call<Comments>("awa", "idea.comments", { projectId: site })).comments[0];
    const theirs = await agent("awa");
    const reply = { projectId: site, commentId: root?.id, body: "Via l’agent d’Awa" };
    const pending = await tool(theirs, "idea_replyComment", reply);
    expect(pending.structuredContent).toMatchObject({ confirmation: { status: "pending" } });
    expect((await db.execute(`select id from idea_comments` as never)).rows).toHaveLength(1);
    // The client's token reads her own thread only.
    const read = await tool(hers, "idea_comments", { projectId: site });
    expect(JSON.stringify(read.structuredContent)).toContain("Via mon agent");
  });

  it("reads like the screen for each person", async () => {
    const { site } = await world();
    await published(site);
    await comment(site, "Lu");
    const read = await tool(await agent("marie"), "idea_comments", { projectId: site });
    expect(read.structuredContent).toMatchObject({ canComment: true, canReply: false });
    const team = await tool(await agent("lea"), "idea_comments", { projectId: site });
    expect(team.structuredContent).toMatchObject({ canComment: false, canReply: true });
  });
});

describe("export and erasure (KO-307, KO-027)", () => {
  async function thread(site: string) {
    const { id } = await comment(site, "Mon avis, avec mon nom Marie Lefèvre.");
    await call("awa", "idea.replyComment", {
      projectId: site,
      commentId: id,
      body: "Merci Marie.",
    });
    await call("lea", "idea.replyComment", { projectId: site, commentId: id, body: "Noté." });
    return id;
  }

  it("hands each person her own messages, and the Owner every one", async () => {
    const { site } = await world();
    await published(site);
    await thread(site);
    const modules = [idea];
    const hers = await buildPersonArchive(db, modules, "marie");
    expect(hers["idea/lune/comments.json"]).toMatchObject([{ authorId: "marie", side: "client" }]);
    const awa = await buildPersonArchive(db, modules, "awa");
    expect(awa["idea/lune/comments.json"]).toMatchObject([{ authorId: "awa", side: "team" }]);
    const owner = await buildOrganizationArchive(db, modules, "lune");
    expect(owner["idea/comments.json"]).toHaveLength(3);
  });

  it("erases a client with her comments and the thread under them, and her name from the team's bell", async () => {
    const { site } = await world();
    await published(site);
    await thread(site);
    await erasePerson(db, [idea], "marie");
    expect((await db.execute(`select id from idea_comments` as never)).rows).toEqual([]);
    expect(JSON.stringify(await db.select().from(coreNotifications))).not.toContain(
      "Marie Lefèvre",
    );
    // The team still reads that something was commented, without her name.
    expect((await bellOf("lea")).map((row) => row.messageKey)).toEqual([
      "idea.notification.commented",
    ]);
  });

  it("erases a team member from her answers and keeps the answers for the project", async () => {
    const { site } = await world();
    await published(site);
    await thread(site);
    await erasePerson(db, [idea], "awa");
    const read = await call<Comments>("lea", "idea.comments", { projectId: site });
    expect(read.comments.map((c) => [c.side, c.author])).toEqual([
      ["client", "Marie Lefèvre"],
      ["team", null],
      ["team", "Léa Martin"],
    ]);
    const hers = await call<Comments>("marie", "idea.comments", { projectId: site });
    expect(hers.comments).toHaveLength(3);
    expect(JSON.stringify(hers)).not.toContain("Awa");
    // Erasing someone already erased does nothing.
    expect(await erasePerson(db, [idea], "awa")).toBe(false);
  });
});

describe("who is told and who is named (KO-307 review)", () => {
  it("stops reading and telling a client once the project is no longer shared with her", async () => {
    const { site } = await world();
    await published(site);
    const { id } = await comment(site, "Avant le retrait");
    await db.delete(coreShares);
    // She no longer reads, writes or follows the project.
    expect((await call("marie", "idea.comments", { projectId: site })).code).toBeDefined();
    expect((await comment(site, "Après le retrait")).code).toBeDefined();
    // The team still answers; nobody is told in her bell, and her name is not given any more.
    const answered = await call("awa", "idea.replyComment", {
      projectId: site,
      commentId: id,
      body: "Réponse",
    });
    expect(answered.code).toBeUndefined();
    expect(await bellOf("marie")).toEqual([]);
    const read = await call<Comments>("awa", "idea.comments", { projectId: site });
    expect(read.comments.map((c) => [c.side, c.author])).toEqual([
      ["client", null],
      ["team", "Awa Diallo"],
    ]);
  });

  it("shows a member who left without a name, and tells nobody for her", async () => {
    const { site } = await world();
    await published(site);
    const { id } = await comment(site, "Avant mon départ");
    await db.execute(`delete from members where user_id = 'marie'` as never);
    const read = await call<Comments>("awa", "idea.comments", { projectId: site });
    expect(read.comments.map((c) => c.author)).toEqual([null]);
    await call("awa", "idea.replyComment", { projectId: site, commentId: id, body: "Réponse" });
    expect(await bellOf("marie")).toEqual([]);
  });

  it("tells only the people of the project who can write the idea, not every member", async () => {
    const { site } = await world();
    await published(site);
    await comment(site, "Pour l’équipe");
    for (const who of ["awa", "lea"]) {
      expect((await bellOf(who)).map((row) => row.messageKey)).toEqual([
        "idea.notification.commented",
      ]);
    }
    for (const who of ["marie", "paul", "leo"]) expect(await bellOf(who)).toEqual([]);
  });
});

describe("two comments at once (KO-307 review)", () => {
  it("never lets more than five through when a client sends many at the same time", async () => {
    const { site } = await world();
    await published(site);
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, index) => comment(site, `En parallèle ${index}`)),
    );
    const accepted = results.filter((result) => result.code === undefined);
    // The calls that found hers still being written, or the limit reached, are refused; none waits.
    expect(accepted.length).toBeGreaterThanOrEqual(1);
    expect(accepted.length).toBeLessThanOrEqual(5);
    expect(results.filter((result) => result.code === "TOO_MANY_REQUESTS")).toHaveLength(
      10 - accepted.length,
    );
    expect((await db.execute(`select id from idea_comments` as never)).rows).toHaveLength(
      accepted.length,
    );
    // Then she may fill the limit and no more.
    for (let index = 0; index < 10; index += 1) await comment(site, `Ensuite ${index}`);
    expect((await db.execute(`select id from idea_comments` as never)).rows).toHaveLength(5);
  });
});

describe("the table's own rules (KO-307 review)", () => {
  it("refuses a side or a status the operations never write", async () => {
    const { site, product } = await world();
    const row = (side: string, status: string) =>
      db.execute(
        `insert into idea_comments (organization_id, space_id, project_id, page, side, body, status)
         values ('lune', '${product.id}', '${site}', 'besoin', '${side}', 'x', '${status}')` as never,
      );
    await expect(row("agency", "open")).rejects.toMatchObject({
      cause: { constraint: "idea_comments_side_check" },
    });
    await expect(row("team", "closed")).rejects.toMatchObject({
      cause: { constraint: "idea_comments_status_check" },
    });
    await row("team", "answered");
  });
});

describe("a client's agent token (KO-307 review)", () => {
  async function limitedAgent(user: string, spaceId: string): Promise<Client> {
    const { token } = await call<{ token: string }>(user, "agents.createToken", {
      name: `${user}'s agent`,
      spaceId,
    });
    const client = new Client({ name: "test-agent", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    clients.push(client);
    return client;
  }
  const tool = async (client: Client, name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as CallToolResult;

  it("stays in her space: it neither reads nor writes on the project, and she cannot ask for the agency's space", async () => {
    const { site, product, salon } = await world();
    await published(site);
    await comment(site, "Vu par mon agent");
    // The project lives in the agency's space and is only shared with hers: a token limited to hers does not reach it.
    const hers = await limitedAgent("marie", salon.id);
    for (const [name, args] of [
      ["idea_comments", { projectId: site }],
      ["idea_comment", { projectId: site, page: "pour-qui", body: "Par mon agent" }],
    ] as const) {
      const result = await tool(hers, name, args);
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.structuredContent)).toContain("kit.error.outsideTokenSpace");
    }
    expect((await db.execute(`select id from idea_comments` as never)).rows).toHaveLength(1);
    // She cannot make a token for the agency's space, and another company's token reads nothing of this project.
    expect(
      (await call("marie", "agents.createToken", { name: "x", spaceId: product.id })).code,
    ).toBe("NOT_FOUND");
    const [ailleurs] = (await db.select().from(coreSpaces)).filter(
      (space) => space.id !== salon.id && space.id !== product.id,
    );
    const theirs = await limitedAgent("leo", ailleurs?.id ?? "");
    expect((await tool(theirs, "idea_comments", { projectId: site })).isError).toBe(true);
  });
});
