import type { PlatformContract, Role } from "@koklo/contract";
import {
  coreActivity,
  coreAgentConfirmations,
  coreAgentTokens,
  coreAiUsage,
  coreRoleGrants,
  coreSpaces,
  coreTeamMembers,
  coreTeams,
  type Database,
  githubInstallations,
  invitations,
  llmCredentials,
  members,
  projects,
  sessions,
} from "@koklo/db";
import { markGithubTokenExpired } from "@koklo/events";
import { productSpace } from "@koklo/kit";
import { llmCredentialAad } from "@koklo/llm";
import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "../src/deps.ts";
import type { GithubAccess } from "../src/github-app.ts";
import { createSpace, defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import {
  cipher,
  createOrganizationAs,
  freshDatabase,
  type Harness,
  harness,
  PUBLIC_URL,
  seedMember,
} from "./helpers.ts";

type Client = ContractRouterClient<PlatformContract>;

let db: Database;
let pool: pg.Pool;

function clientOf(h: Harness, headers: Record<string, string> = {}): Client {
  return createORPCClient(
    new RPCLink({
      url: `${PUBLIC_URL}/rpc`,
      headers,
      fetch: async (request) => h.app.fetch(request as Request),
    }),
  );
}

/** Fixed identity chosen by the `x-test-user` header (access tests do not go through sign-in). */
const people: Record<string, Actor> = {};
function person(id: string, organizationId: string | null, role: Role | null): Actor {
  const actor = { id, name: id, email: `${id}@example.com`, image: null, organizationId, role };
  people[id] = actor;
  return actor;
}
const byHeader = (request: Request) => people[request.headers.get("x-test-user") ?? ""];

/**
 * The refusals the hand-written routes named with codes of their own, which the operations now say with a Kit error's
 * message key (KO-019).
 */
const REFUSALS_BY_KEY: Record<string, string> = {
  "kit.error.llmBaseUrlRequired": "INVALID",
  "kit.error.llmBaseUrlNotAllowed": "INVALID",
  "kit.error.llmBaseUrlNotHttps": "INVALID",
  "kit.error.encryptionUnavailable": "ENCRYPTION_UNAVAILABLE",
  "kit.error.installationRequired": "INSTALLATION_REQUIRED",
};

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "OK";
  } catch (error) {
    if (error instanceof ORPCError) {
      const key = (error.data as { key?: string } | undefined)?.key;
      return (key && REFUSALS_BY_KEY[key]) ?? error.code;
    }
    throw error;
  }
}

/** A member of the organization, with the grant her role gives since KO-006 (what joining through Koklo does). */
async function seedMemberWithGrant(
  user: { id: string; name: string },
  organization: { id: string; role: Role },
) {
  await seedMember(db, user, organization);
  await grantLegacyRole(db, {
    organizationId: organization.id,
    userId: user.id,
    role: organization.role,
  });
}

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterAll(async () => {
  await pool?.end();
});

describe("sign-in (Better Auth)", () => {
  it("email link, cookie session, creation of an organization one owns", async () => {
    const h = harness(db);
    const sent = await h.app.fetch(
      new Request(`${PUBLIC_URL}/api/auth/sign-in/magic-link`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: PUBLIC_URL },
        body: JSON.stringify({ email: "jo@example.com", name: "Jo", callbackURL: "/" }),
      }),
    );
    expect(sent.status).toBe(200);
    const link = h.mail[0]?.text.match(/https?:\/\/\S+/)?.[0];
    expect(link).toBeDefined();

    const verified = await h.app.fetch(new Request(link as string, { redirect: "manual" }));
    expect(verified.status).toBe(302);
    const cookie = verified.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    expect(cookie).toContain("session_token");

    const client = clientOf(h, { cookie });
    const me = await client.me.get();
    expect(me.user.email).toBe("jo@example.com");
    expect(me.organizations).toEqual([]);
    expect(await codeOf(client.projects.list())).toBe("FORBIDDEN");

    const created = await createOrganizationAs(h, cookie, {
      name: "Atelier Jo",
      slug: "atelier-jo",
    });
    expect(created.status).toBe(200);
    const after = await client.me.get();
    expect(after.organizations).toEqual([
      expect.objectContaining({ name: "Atelier Jo", role: "owner" }),
    ]);
    expect(after.activeOrganizationId).toBe(after.organizations[0]?.id);
    expect(await client.projects.list()).toEqual([]);
  });

  it("without a session: 401 on the API and on the real-time stream", async () => {
    const h = harness(db);
    expect(await codeOf(clientOf(h).projects.list())).toBe("UNAUTHORIZED");
    const events = await h.app.fetch(new Request(`${PUBLIC_URL}/events?projects=x`));
    expect(events.status).toBe(401);
  });
});

describe("isolation by organization and roles", () => {
  it("a project of another organization is not found, in real time too", async () => {
    await seedMemberWithGrant({ id: "alice", name: "Alice" }, { id: "org-a", role: "owner" });
    await seedMemberWithGrant({ id: "bob", name: "Bob" }, { id: "org-b", role: "owner" });
    person("alice", "org-a", "owner");
    person("bob", "org-b", "owner");
    const h = harness(db, { as: byHeader });
    const alice = clientOf(h, { "x-test-user": "alice" });
    const bob = clientOf(h, { "x-test-user": "bob" });

    const project = await alice.projects.create({
      name: "Démo",
      repository: { mode: "link", repoOwner: "acme", repoName: "demo" },
    });
    expect(await bob.projects.list()).toEqual([]);
    expect(
      await codeOf(bob.functional.listEntities({ projectId: project.id, kind: "feature" })),
    ).toBe("NOT_FOUND");
    expect(
      await codeOf(
        bob.functional.createEntity({
          projectId: project.id,
          kind: "feature",
          data: { titre: "Intrusion" },
        }),
      ),
    ).toBe("NOT_FOUND");
    const events = await h.app.fetch(
      new Request(`${PUBLIC_URL}/events?projects=${project.id}`, {
        headers: { "x-test-user": "bob" },
      }),
    );
    expect(events.status).toBe(404);
  });

  it("the developer writes the spec but does not create a project; the client has no access", async () => {
    await seedMemberWithGrant({ id: "alice", name: "Alice" }, { id: "org-a", role: "owner" });
    await seedMemberWithGrant({ id: "dev", name: "Dev" }, { id: "org-a", role: "dev" });
    await seedMemberWithGrant({ id: "client", name: "Client" }, { id: "org-a", role: "client" });
    person("alice", "org-a", "owner");
    person("dev", "org-a", "dev");
    person("client", "org-a", "client");
    const h = harness(db, { as: byHeader });
    const owner = clientOf(h, { "x-test-user": "alice" });
    const dev = clientOf(h, { "x-test-user": "dev" });
    const client = clientOf(h, { "x-test-user": "client" });

    const project = await owner.projects.create({
      name: "Démo",
      repository: { mode: "link", repoOwner: "acme", repoName: "demo" },
    });
    expect(
      await codeOf(
        dev.projects.create({
          name: "X",
          repository: { mode: "link", repoOwner: "a", repoName: "b" },
        }),
      ),
    ).toBe("FORBIDDEN");
    expect(
      await codeOf(dev.functional.listEntities({ projectId: project.id, kind: "feature" })),
    ).toBe("OK");
    expect(
      await codeOf(client.functional.listEntities({ projectId: project.id, kind: "feature" })),
      // A project outside the client's spaces is not revealed: not found rather than forbidden (ADR 0006).
    ).toBe("NOT_FOUND");
  });
});

describe("AI keys", () => {
  async function ownerAndDev() {
    await seedMemberWithGrant({ id: "alice", name: "Alice" }, { id: "org-a", role: "owner" });
    await seedMemberWithGrant({ id: "dev", name: "Dev" }, { id: "org-a", role: "dev" });
    person("alice", "org-a", "owner");
    person("dev", "org-a", "dev");
    const h = harness(db, { as: byHeader });
    return {
      h,
      owner: clientOf(h, { "x-test-user": "alice" }),
      dev: clientOf(h, { "x-test-user": "dev" }),
    };
  }

  it("encrypted in the database, bound to the organization and the provider, never sent back", async () => {
    const { owner, dev } = await ownerAndDev();

    const saved = await owner.settings.setAiKey({
      provider: "anthropic",
      apiKey: "sk-ant-secret-1234",
      defaultModel: "claude-opus-5-5",
    });
    expect(saved).toMatchObject({
      ok: true,
      model: "claude-opus-5-5",
      credential: { provider: "anthropic", hint: "1234", invalidated: false },
    });
    expect(JSON.stringify(saved)).not.toContain("secret");
    expect(JSON.stringify(await owner.settings.listAiKeys())).not.toContain("secret");

    const [row] = await db.select().from(llmCredentials);
    if (!row) throw new Error("row missing");
    expect(row.ciphertext.toString("utf8")).not.toContain("sk-ant");
    const secret = { ciphertext: row.ciphertext, nonce: row.nonce, keyVersion: row.keyVersion };
    expect(cipher.decrypt(secret, llmCredentialAad("org-a", "anthropic"))).toBe(
      "sk-ant-secret-1234",
    );
    expect(() => cipher.decrypt(secret, llmCredentialAad("org-b", "anthropic"))).toThrow();

    await owner.settings.setAiKey({ provider: "anthropic", apiKey: "sk-ant-autre-9999" });
    expect((await owner.settings.listAiKeys()).map((key) => key.hint)).toEqual(["9999"]);

    expect(
      await codeOf(dev.settings.setAiKey({ provider: "openai", apiKey: "sk-openai-0000" })),
    ).toBe("FORBIDDEN");
    expect(
      await codeOf(
        owner.settings.setAiKey({ provider: "openai_compatible", apiKey: "sk-xxxx-0000" }),
      ),
    ).toBe("OK");
    await owner.settings.removeAiKey({ provider: "anthropic" });
    expect(await owner.settings.listAiKeys()).toEqual([]);
  });

  it("an invalid key is refused with a plain sentence and is not saved", async () => {
    const { h, owner } = await ownerAndDev();
    await owner.settings.setAiKey({ provider: "anthropic", apiKey: "sk-ant-good-1111" });

    const refused = await owner.settings.setAiKey({
      provider: "anthropic",
      apiKey: "sk-ant-refused-2222",
    });
    expect(refused).toEqual({
      ok: false,
      reason: "refused",
      message: expect.stringContaining("Anthropic"),
    });
    if (refused.ok) throw new Error("expected a refusal");
    // One plain sentence, not the provider's words or the key.
    expect(refused.message).toBe(
      "Anthropic refuses this key. Check that it is copied in full, or create a new one.",
    );
    expect(refused.message).not.toContain("2222");

    // Nothing new was saved: the previous key is still the only one, and still decrypts to itself.
    const rows = await db.select().from(llmCredentials);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.hint).toBe("1111");
    expect(h.keyChecks.map((check) => check.apiKey)).toEqual([
      "sk-ant-good-1111",
      "sk-ant-refused-2222",
    ]);
  });

  it("an invalid first key saves nothing at all", async () => {
    const { owner } = await ownerAndDev();
    const refused = await owner.settings.setAiKey({
      provider: "openai",
      apiKey: "sk-refused-0001",
    });
    expect(refused.ok).toBe(false);
    expect(await db.select().from(llmCredentials)).toEqual([]);
    expect(await owner.settings.listAiKeys()).toEqual([]);
  });

  it("says in plain words why each failure happened, and never the provider's words", async () => {
    const { owner } = await ownerAndDev();
    const sentence = async (apiKey: string) => {
      const answer = await owner.settings.verifyAiKey({ provider: "mistral", apiKey });
      if (answer.ok) throw new Error("expected a refusal");
      return [answer.reason, answer.message];
    };
    expect(await sentence("sk-quota-00000")).toEqual([
      "quota",
      "Mistral recognizes this key, but the account has no credit left. Add credit with your provider, then try again.",
    ]);
    expect(await sentence("sk-slow-000000")).toEqual([
      "timeout",
      "Mistral did not answer in time. Try again in a moment.",
    ]);
  });

  it("verify tries a key without saving it", async () => {
    const { h, owner } = await ownerAndDev();
    expect(
      await owner.settings.verifyAiKey({ provider: "openai", apiKey: "sk-openai-7777" }),
    ).toEqual({ ok: true, model: "gpt-5.4-mini", sentence: "I am ready to help." });
    expect(h.keyChecks).toHaveLength(1);
    expect(await db.select().from(llmCredentials)).toEqual([]);
  });

  it("a server of her own needs a model, and gets the address it was given", async () => {
    const { h, owner } = await ownerAndDev();
    const compatible = { provider: "openai_compatible", apiKey: "sk-local-0000" } as const;
    expect(await owner.settings.verifyAiKey(compatible)).toMatchObject({
      ok: false,
      reason: "invalid",
    });
    expect(h.keyChecks).toHaveLength(0);
    expect(
      await owner.settings.setAiKey({
        ...compatible,
        defaultModel: "local-1",
        baseUrl: "https://llm.example.test/v1",
      }),
    ).toMatchObject({ ok: true, model: "local-1", credential: { hint: "0000" } });
    expect(h.keyChecks[0]).toMatchObject({
      baseUrl: "https://llm.example.test/v1",
      model: "local-1",
    });
  });

  it("validates every input on the server", async () => {
    const { owner } = await ownerAndDev();
    const bad = [
      { provider: "anthropic", apiKey: "short" },
      { provider: "anthropic", apiKey: "x".repeat(501) },
      { provider: "nobody", apiKey: "sk-ant-secret-1234" },
      { provider: "anthropic", apiKey: "sk-ant-secret-1234", defaultModel: "../../etc/passwd" },
      { provider: "anthropic", apiKey: "sk-ant-secret-1234", defaultModel: "a/b/c" },
      { provider: "openai_compatible", apiKey: "sk-ant-secret-1234", baseUrl: "not a url" },
    ];
    for (const input of bad) {
      // biome-ignore lint/suspicious/noExplicitAny: malformed input is the point
      expect(await codeOf(owner.settings.setAiKey(input as any)), JSON.stringify(input)).toBe(
        "BAD_REQUEST",
      );
    }
    // A key with a control character passes the shape but is refused by the check, never thrown.
    expect(
      await owner.settings.verifyAiKey({ provider: "openai", apiKey: "sk-\n-bad-key-0" }),
    ).toMatchObject({ ok: false, reason: "invalid" });
    expect(await db.select().from(llmCredentials)).toEqual([]);
  });

  it("the key is nowhere in the activity log", async () => {
    const { owner } = await ownerAndDev();
    await owner.settings.setAiKey({ provider: "anthropic", apiKey: "sk-ant-LOGSENTINEL-4321" });
    await owner.settings.setAiKey({ provider: "anthropic", apiKey: "sk-ant-refused-LOGSENTINEL" });
    const log = await db.select().from(coreActivity);
    expect(JSON.stringify(log)).not.toContain("LOGSENTINEL");
    // The accepted key is logged as saved once; the refused one leaves no row at all, and never one that says "saved".
    const saved = log.filter((entry) => entry.operationId === "settings.setAiKey");
    expect(saved).toHaveLength(1);
    expect(saved[0]?.messageKey).toBe("kit.log.llmKeySaved");
  });

  it("a refused key leaves nothing in the activity log", async () => {
    const { owner } = await ownerAndDev();
    const refused = await owner.settings.setAiKey({
      provider: "anthropic",
      apiKey: "sk-ant-refused-2222",
    });
    expect(refused.ok).toBe(false);
    expect(
      (await db.select().from(coreActivity)).filter(
        (entry) => entry.operationId === "settings.setAiKey",
      ),
    ).toEqual([]);
  });

  it("key checks of one organization run two at a time and never hold the pool", async () => {
    await seedMemberWithGrant({ id: "alice", name: "Alice" }, { id: "org-a", role: "owner" });
    person("alice", "org-a", "owner");
    const release: (() => void)[] = [];
    const h = harness(db, {
      as: byHeader,
      aiKeyCheck: () =>
        new Promise((resolve) => {
          release.push(() => resolve({ ok: true, model: "m", sentence: "ready" }));
        }),
    });
    const owner = clientOf(h, { "x-test-user": "alice" });
    const attempts = Array.from({ length: 6 }, (_, index) =>
      owner.settings.setAiKey({ provider: "anthropic", apiKey: `sk-ant-never-000${index}` }),
    );
    const settled = attempts.map((attempt) => codeOf(attempt));
    // Two reach the server that never answers; the rest are refused at once.
    await vi.waitFor(() => expect(release).toHaveLength(2));
    // The pool is free while they wait: an ordinary read answers.
    expect(await owner.settings.listAiKeys()).toEqual([]);
    for (const open of release) open();
    const codes = await Promise.all(settled);
    expect(codes.filter((code) => code === "OK")).toHaveLength(2);
    expect(
      codes.filter((code) => code === "RATE_LIMITED" || code === "TOO_MANY_REQUESTS"),
    ).toHaveLength(4);
  });

  it("only the Owner and Admin try, save, list or remove keys", async () => {
    const { dev } = await ownerAndDev();
    for (const call of [
      () => dev.settings.listAiKeys(),
      () => dev.settings.verifyAiKey({ provider: "openai", apiKey: "sk-openai-0000" }),
      () => dev.settings.setAiKey({ provider: "openai", apiKey: "sk-openai-0000" }),
      () => dev.settings.removeAiKey({ provider: "openai" }),
    ]) {
      expect(await codeOf(call())).toBe("FORBIDDEN");
    }
  });

  it("me.get tells whether the organization has a key, so Koklo can say it needs one", async () => {
    const { owner, dev } = await ownerAndDev();
    const hasKey = async (client: typeof owner) =>
      (await client.me.get()).organizations.map((org) => org.hasAiKey);
    // "Plus tard": no key was ever set, and both people are told so.
    expect(await hasKey(owner)).toEqual([false]);
    expect(await hasKey(dev)).toEqual([false]);
    await owner.settings.setAiKey({ provider: "anthropic", apiKey: "sk-ant-good-1111" });
    expect(await hasKey(dev)).toEqual([true]);
    await owner.settings.removeAiKey({ provider: "anthropic" });
    expect(await hasKey(dev)).toEqual([false]);
  });

  it("without an encryption key on the server: explicit refusal", async () => {
    await seedMemberWithGrant({ id: "alice", name: "Alice" }, { id: "org-a", role: "owner" });
    person("alice", "org-a", "owner");
    const h = harness(db, { as: byHeader, withCipher: false });
    const owner = clientOf(h, { "x-test-user": "alice" });
    expect(
      await codeOf(owner.settings.setAiKey({ provider: "openai", apiKey: "sk-openai-0000" })),
    ).toBe("ENCRYPTION_UNAVAILABLE");
  });
});

describe("GitHub App", () => {
  const fakeGithub = (ownedBy: Record<number, string>): GithubAccess => ({
    installUrl: (state) => `https://github.com/apps/koklo/installations/new?state=${state}`,
    verifyInstallation: async (code, installationId) =>
      ownedBy[installationId] === code
        ? { installationId, accountLogin: "acme", accountType: "Organization" }
        : null,
    listRepos: async () => [
      {
        owner: "acme",
        ownerKind: "organization",
        name: "spec",
        defaultBranch: "main",
        private: true,
      },
    ],
  });

  async function callback(h: Harness, user: string, query: string) {
    const response = await h.app.fetch(
      new Request(`${PUBLIC_URL}/api/github/callback?${query}`, {
        headers: { "x-test-user": user },
      }),
    );
    return new URL(response.headers.get("location") ?? "").searchParams.get("github");
  }

  it("installation proven by the person's code, single-use state, then project creation", async () => {
    await seedMemberWithGrant({ id: "alice", name: "Alice" }, { id: "org-a", role: "owner" });
    await seedMemberWithGrant({ id: "mallory", name: "Mallory" }, { id: "org-m", role: "owner" });
    person("alice", "org-a", "owner");
    person("mallory", "org-m", "owner");
    const h = harness(db, {
      as: byHeader,
      gitMode: "github",
      github: fakeGithub({ 42: "code-alice" }),
    });
    const alice = clientOf(h, { "x-test-user": "alice" });

    expect(
      await codeOf(
        alice.projects.create({
          name: "Démo",
          repository: { mode: "link", repoOwner: "acme", repoName: "spec" },
        }),
      ),
    ).toBe("INSTALLATION_REQUIRED");

    const { url } = await alice.settings.startGithubInstall();
    const state = new URL(url).searchParams.get("state") ?? "";
    // Alice's state is no use to Mallory.
    expect(await callback(h, "mallory", `state=${state}&installation_id=42&code=code-alice`)).toBe(
      "etat-invalide",
    );
    expect(await callback(h, "alice", `state=${state}&installation_id=42&code=code-alice`)).toBe(
      "ok",
    );
    // Replayed: refused.
    expect(await callback(h, "alice", `state=${state}&installation_id=42&code=code-alice`)).toBe(
      "etat-invalide",
    );
    // Mallory cannot claim installation 42 without the code of a person who sees it.
    const mallory = clientOf(h, { "x-test-user": "mallory" });
    const other = new URL((await mallory.settings.startGithubInstall()).url).searchParams.get(
      "state",
    );
    expect(
      await callback(h, "mallory", `state=${other}&installation_id=42&code=code-mallory`),
    ).toBe("installation-refusee");
    expect(await db.select().from(githubInstallations)).toHaveLength(1);

    expect((await alice.settings.getGithub()).installations).toEqual([
      {
        installationId: 42,
        accountLogin: "acme",
        accountType: "Organization",
        tokenExpiredAt: null,
      },
    ]);
    expect(await codeOf(mallory.settings.listGithubRepos({ installationId: 42 }))).toBe(
      "NOT_FOUND",
    );
    // Nothing is asked of GitHub in the request: whether a linked repository can be reached is the worker's check
    // (`projects.creationStatus` flags it), so a repository the installation does not hold is no refusal here.
    const stranger = await alice.projects.create({
      name: "Démo",
      repository: { mode: "link", installationId: 42, repoOwner: "acme", repoName: "autre" },
    });
    const project = await alice.projects.create({
      name: "Démo",
      repository: { mode: "link", installationId: 42, repoOwner: "acme", repoName: "spec" },
    });
    expect(project.repoName).toBe("spec");
    // The worker creates the repository and syncs the spec afterwards: the request only hands the project over.
    expect(h.creations).toEqual([stranger.id, project.id]);
    expect(h.synced).not.toContain(project.id);
    // Koklo creates the repository in the installation's account, named after the project, without asking GitHub.
    const made = await alice.projects.create({ name: "Portail de réservation" });
    expect(made).toMatchObject({
      repoOwner: "acme",
      repoName: "portail-de-reservation",
      branch: "main",
    });
    expect(await alice.projects.create({ name: "Portail de réservation" })).toMatchObject({
      repoName: "portail-de-reservation-2",
    });
  });
});

describe("the organization's desktop (KO-105)", () => {
  /** Awa owns Atelier Lumière with Moussa (dev), Léa (designer) and Marie (client); two projects. */
  async function atelier() {
    await seedMemberWithGrant({ id: "awa", name: "Awa Diallo" }, { id: "org-a", role: "owner" });
    await seedMemberWithGrant(
      { id: "marie", name: "Marie Lefèvre" },
      { id: "org-a", role: "client" },
    );
    await seedMemberWithGrant({ id: "moussa", name: "Moussa Keita" }, { id: "org-a", role: "dev" });
    await seedMemberWithGrant({ id: "lea", name: "Léa Martin" }, { id: "org-a", role: "designer" });
    for (const [id, role] of [
      ["awa", "owner"],
      ["marie", "client"],
      ["moussa", "dev"],
      ["lea", "designer"],
    ] as const)
      person(id, "org-a", role);
    const h = harness(db, { as: byHeader });
    return {
      h,
      awa: clientOf(h, { "x-test-user": "awa" }),
      lea: clientOf(h, { "x-test-user": "lea" }),
      marie: clientOf(h, { "x-test-user": "marie" }),
    };
  }

  it("team.summary counts the agency's people, the Owner first, and keeps the client side apart", async () => {
    const { awa, lea, marie } = await atelier();
    const summary = await awa.team.summary();
    expect(summary.count).toBe(3);
    expect(summary.people.map((who) => [who.name, who.role])).toEqual([
      ["Awa Diallo", "owner"],
      ["Moussa Keita", "dev"],
      ["Léa Martin", "designer"],
    ]);
    expect(summary.clients).toEqual([{ id: "marie", name: "Marie Lefèvre", role: "client" }]);
    expect(summary.clientCount).toBe(1);
    // Every person of the agency may see it, a designer too; the client is not shown the agency's team.
    expect((await lea.team.summary()).count).toBe(3);
    expect(await codeOf(marie.team.summary())).toBe("FORBIDDEN");
  });

  it("team.members lists the agency's people with their roles, for every role of the agency (KO-301)", async () => {
    const { awa, lea, marie } = await atelier();
    const asAwa = await awa.team.members();
    expect(asAwa.members.map((who) => [who.name, who.role, who.you])).toEqual([
      ["Awa Diallo", "owner", true],
      ["Moussa Keita", "dev", false],
      ["Léa Martin", "designer", false],
    ]);
    expect(asAwa).toMatchObject({ canManage: true, invitations: [] });
    // Léa sees the same people, without anything to change.
    const asLea = await lea.team.members();
    expect(asLea.members).toHaveLength(3);
    expect(asLea.canManage).toBe(false);
    expect(await codeOf(marie.team.members())).toBe("FORBIDDEN");
    expect(await codeOf(marie.team.roles())).toBe("FORBIDDEN");
  });

  it("team.members shows the organization's invitations: pending, expired, accepted; canceled ones are gone (KO-301)", async () => {
    const { awa, lea } = await atelier();
    const day = 24 * 3600 * 1000;
    await db.insert(invitations).values(
      [
        ["i1", "karim@example.com", "dev", "pending", Date.now() + 3 * day],
        ["i2", "old@example.com", "designer", "pending", Date.now() - day],
        ["i3", "moussa@example.com", "dev", "accepted", Date.now() + day],
        ["i4", "gone@example.com", "dev", "canceled", Date.now() + day],
      ].map(([id, email, role, status, expires], index) => ({
        id: String(id),
        organizationId: "org-a",
        email: String(email),
        role: String(role),
        status: String(status),
        expiresAt: new Date(Number(expires)),
        inviterId: "awa",
        createdAt: new Date(Date.UTC(2026, 1, 2, 9, index)),
      })),
    );
    const { invitations: listed } = await awa.team.members();
    expect(listed.map((invitation) => [invitation.email, invitation.status])).toEqual([
      ["karim@example.com", "pending"],
      ["old@example.com", "expired"],
      ["moussa@example.com", "accepted"],
    ]);
    expect(listed[0]).toMatchObject({ role: "dev", invitedBy: "Awa Diallo", acceptedAt: null });
    // An accepted invitation tells the day the person arrived; the others tell nothing.
    const [arrival] = await db.select().from(members).where(eq(members.userId, "moussa"));
    expect(listed[2]?.acceptedAt).toBe(arrival?.createdAt.toISOString());
    // The invitations are for the managers: a Designer sees the people only.
    expect((await lea.team.members()).invitations).toEqual([]);
  });

  it("team.roles tells what each of the six roles can do, drawn from the permissions (KO-301)", async () => {
    const { lea } = await atelier();
    const { roles } = await lea.team.roles();
    expect(roles.map((role) => [role.id, role.appliesTo])).toEqual([
      ["owner", "organization"],
      ["admin", "organization"],
      ["dev", "space"],
      ["designer", "space"],
      ["client", "project"],
      ["business", "project"],
    ]);
    const can = (id: string) => roles.find((role) => role.id === id)?.can ?? [];
    expect(can("owner")).toContain("manageOrganization");
    expect(can("dev")).not.toContain("manageOrganization");
    expect(can("dev")).toEqual(expect.arrayContaining(["manageTickets", "mergePullRequest"]));
    // The Designer takes tickets but neither manages the sprints nor merges code; only the client side validates.
    expect(can("designer")).toContain("takeTicket");
    expect(can("designer")).not.toContain("manageTickets");
    expect(can("designer")).not.toContain("mergePullRequest");
    expect(can("client")).toEqual(["validate", "comment", "seeProgress"]);
    expect(can("business")).toEqual(["seeProgress"]);
    expect(can("owner")).not.toContain("validate");
  });

  it("team.changeRole moves the grants with the role, and a Designer cannot change anything (KO-301)", async () => {
    const { awa, lea } = await atelier();
    expect(await codeOf(lea.team.changeRole({ userId: "moussa", role: "admin" }))).toBe(
      "FORBIDDEN",
    );
    const changed = await awa.team.changeRole({ userId: "lea", role: "dev" });
    expect(changed).toMatchObject({ id: "lea", role: "dev" });
    const [row] = await db.select().from(members).where(eq(members.userId, "lea"));
    expect(row?.role).toBe("dev");
    const grants = await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "lea"));
    expect(grants.map((grant) => grant.role)).toEqual(["developer"]);
    // Léa's own session now holds the Developer's rights, not the Designer's.
    people.lea = { ...person("lea", "org-a", "dev") };
    expect((await lea.team.members()).canManage).toBe(false);
    const [entry] = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "team.changeRole"));
    // The entry names the new role, never the person (erasing her must be able to find all she is in).
    expect(entry).toMatchObject({
      messageKey: "kit.log.memberRoleChanged",
      messageParams: { role: "dev" },
    });
  });

  it("team.changeRole refuses a client, an unknown person, and an Admin who touches the Owner role (KO-301)", async () => {
    const { awa } = await atelier();
    expect(await codeOf(awa.team.changeRole({ userId: "marie", role: "dev" }))).toBe("NOT_FOUND");
    expect(await codeOf(awa.team.changeRole({ userId: "nobody", role: "dev" }))).toBe("NOT_FOUND");
    await awa.team.changeRole({ userId: "moussa", role: "admin" });
    people.moussa = person("moussa", "org-a", "admin");
    const moussa = clientOf(harness(db, { as: byHeader }), { "x-test-user": "moussa" });
    // An Admin manages the team but neither takes the Owner role nor touches the Owner.
    expect(await codeOf(moussa.team.changeRole({ userId: "lea", role: "owner" }))).toBe(
      "FORBIDDEN",
    );
    expect(await codeOf(moussa.team.changeRole({ userId: "awa", role: "dev" }))).toBe("FORBIDDEN");
    expect(await codeOf(moussa.team.removeMember({ userId: "awa" }))).toBe("FORBIDDEN");
    expect(await moussa.team.changeRole({ userId: "lea", role: "dev" })).toMatchObject({
      role: "dev",
    });
  });

  it("the only Owner cannot leave or give up the role, then can once another Owner exists (KO-301)", async () => {
    const { awa } = await atelier();
    const refusal = async (promise: Promise<unknown>) => {
      try {
        await promise;
        return undefined;
      } catch (error) {
        return error instanceof ORPCError ? (error.data as { key?: string }).key : undefined;
      }
    };
    expect(await refusal(awa.team.removeMember({ userId: "awa" }))).toBe("kit.error.lastOwner");
    expect(await refusal(awa.team.changeRole({ userId: "awa", role: "admin" }))).toBe(
      "kit.error.lastOwner",
    );
    await awa.team.changeRole({ userId: "moussa", role: "owner" });
    expect(await awa.team.changeRole({ userId: "awa", role: "admin" })).toMatchObject({
      role: "admin",
    });
  });

  it("team.removeMember removes the person and every grant, and the person is gone from the team (KO-301)", async () => {
    const { awa } = await atelier();
    expect(await awa.team.removeMember({ userId: "lea" })).toMatchObject({ userId: "lea" });
    expect(await db.select().from(members).where(eq(members.userId, "lea"))).toEqual([]);
    expect(await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "lea"))).toEqual(
      [],
    );
    expect((await awa.team.members()).members.map((who) => who.id)).toEqual(["awa", "moussa"]);
    expect(await codeOf(awa.team.removeMember({ userId: "lea" }))).toBe("NOT_FOUND");
  });

  it("team.removeMember lets every member of the agency leave, but removing someone else is for the managers (KO-301)", async () => {
    const { awa, lea } = await atelier();
    expect(await codeOf(lea.team.removeMember({ userId: "moussa" }))).toBe("FORBIDDEN");
    expect(await lea.team.removeMember({ userId: "lea" })).toMatchObject({ userId: "lea" });
    expect(await db.select().from(members).where(eq(members.userId, "lea"))).toEqual([]);
    // The last Owner cannot leave, whoever she is.
    expect(await codeOf(awa.team.removeMember({ userId: "awa" }))).toBe("CONFLICT");
  });

  it("team.changeRole and team.removeMember never reach a person of another organization (KO-301)", async () => {
    const { awa } = await atelier();
    await seedMemberWithGrant({ id: "bob", name: "Bob" }, { id: "org-b", role: "dev" });
    expect(await codeOf(awa.team.changeRole({ userId: "bob", role: "admin" }))).toBe("NOT_FOUND");
    expect(await codeOf(awa.team.removeMember({ userId: "bob" }))).toBe("NOT_FOUND");
    const [row] = await db.select().from(members).where(eq(members.userId, "bob"));
    expect(row).toMatchObject({ organizationId: "org-b", role: "dev" });
  });

  it("the last Owner rule holds when two Owners step down together (KO-301)", async () => {
    const { awa } = await atelier();
    await awa.team.changeRole({ userId: "moussa", role: "owner" });
    const moussa = clientOf(harness(db, { as: byHeader }), { "x-test-user": "moussa" });
    const settled = await Promise.allSettled([
      awa.team.changeRole({ userId: "awa", role: "admin" }),
      moussa.team.changeRole({ userId: "moussa", role: "admin" }),
    ]);
    const refused = settled.flatMap((result) =>
      result.status === "rejected" && result.reason instanceof ORPCError
        ? [result.reason.code]
        : [],
    );
    expect(settled.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(refused).toEqual(["CONFLICT"]);
    const owners = await db.select().from(members).where(eq(members.role, "owner"));
    expect(owners).toHaveLength(1);
  });

  it("the organization keeps an Owner when two Owners remove each other together (KO-301)", async () => {
    const { awa } = await atelier();
    await awa.team.changeRole({ userId: "moussa", role: "owner" });
    const moussa = clientOf(harness(db, { as: byHeader }), { "x-test-user": "moussa" });
    await Promise.allSettled([
      awa.team.removeMember({ userId: "moussa" }),
      moussa.team.removeMember({ userId: "awa" }),
    ]);
    const owners = await db.select().from(members).where(eq(members.role, "owner"));
    expect(owners).toHaveLength(1);
  });

  it("team.changeRole keeps the access a person has in every Product space (KO-301)", async () => {
    const { awa } = await atelier();
    const first = await defaultSpaceOf(db, "org-a", productSpace);
    const second = await createSpace(db, { organizationId: "org-a", template: productSpace });
    await db.insert(coreRoleGrants).values({
      organizationId: "org-a",
      userId: "lea",
      scope: "space",
      scopeId: second.id,
      role: "designer",
    });
    await awa.team.changeRole({ userId: "lea", role: "dev" });
    const grants = await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "lea"));
    expect(grants.map((grant) => [grant.scopeId, grant.role]).sort()).toEqual(
      [
        [first.id, "developer"],
        [second.id, "developer"],
      ].sort(),
    );
    // From Admin (an organization grant) to a space role, the default space gets the grant; none is left behind.
    await awa.team.changeRole({ userId: "moussa", role: "admin" });
    await awa.team.changeRole({ userId: "moussa", role: "designer" });
    const moussa = await db
      .select()
      .from(coreRoleGrants)
      .where(eq(coreRoleGrants.userId, "moussa"));
    expect(moussa.map((grant) => [grant.scope, grant.scopeId, grant.role])).toEqual([
      ["space", first.id, "designer"],
    ]);
  });

  it("removing a member also takes the lead of a space, her teams, her agent's confirmations and tokens (KO-301)", async () => {
    const { awa } = await atelier();
    const space = await defaultSpaceOf(db, "org-a", productSpace, "lea");
    const [team] = await db
      .insert(coreTeams)
      .values({ organizationId: "org-a", spaceId: space.id, name: "Front" })
      .returning();
    await db.insert(coreTeamMembers).values({ teamId: team?.id ?? "", userId: "lea" });
    const [token] = await db
      .insert(coreAgentTokens)
      .values({
        organizationId: "org-a",
        userId: "lea",
        name: "Claude",
        tokenHash: "h",
        tokenPrefix: "k",
      })
      .returning();
    await db.insert(coreAgentConfirmations).values({
      organizationId: "org-a",
      userId: "lea",
      tokenId: token?.id ?? null,
      operationId: "projects.update",
      input: {},
      inputHash: "x",
      expiresAt: new Date(Date.now() + 3600_000),
    });
    await db.insert(sessions).values({
      id: "s1",
      token: "t1",
      userId: "lea",
      expiresAt: new Date(Date.now() + 3600_000),
      activeOrganizationId: "org-a",
    });
    await awa.team.removeMember({ userId: "lea" });
    const [led] = await db.select().from(coreSpaces).where(eq(coreSpaces.id, space.id));
    expect(led?.leadId).toBeNull();
    expect(
      await db.select().from(coreTeamMembers).where(eq(coreTeamMembers.userId, "lea")),
    ).toEqual([]);
    expect(
      await db
        .select()
        .from(coreAgentConfirmations)
        .where(eq(coreAgentConfirmations.userId, "lea")),
    ).toEqual([]);
    const [revoked] = await db
      .select()
      .from(coreAgentTokens)
      .where(eq(coreAgentTokens.userId, "lea"));
    expect(revoked?.revokedAt).toBeInstanceOf(Date);
    const [session] = await db.select().from(sessions).where(eq(sessions.id, "s1"));
    expect(session?.activeOrganizationId).toBeNull();
  });

  it("agent.monthlyUsage tells the month's usage and the key's provider, to the Owner and Admin only", async () => {
    const { awa, lea } = await atelier();
    expect(await awa.agent.monthlyUsage()).toMatchObject({
      tokens: 0,
      calls: 0,
      keyProvider: null,
      capMicroUsd: null,
      plannedTokens: null,
      leadingProject: null,
    });
    await awa.settings.setAiKey({ provider: "anthropic", apiKey: "sk-ant-good-1111" });
    const month = new Date().toISOString().slice(0, 7);
    await db.insert(coreAiUsage).values({
      organizationId: "org-a",
      month,
      calls: 12,
      inputTokens: 900_000,
      outputTokens: 300_000,
      costMicroUsd: 4_200_000,
    });
    // Another month is not this one's.
    await db.insert(coreAiUsage).values({
      organizationId: "org-a",
      month: "2020-01",
      calls: 1,
      inputTokens: 5,
      outputTokens: 5,
      costMicroUsd: 1,
    });
    expect(await awa.agent.monthlyUsage()).toMatchObject({
      month,
      tokens: 1_200_000,
      inputTokens: 900_000,
      outputTokens: 300_000,
      calls: 12,
      costMicroUsd: 4_200_000,
      keyProvider: "anthropic",
    });
    expect(await codeOf(lea.agent.monthlyUsage())).toBe("FORBIDDEN");
  });

  it("an expired GitHub token puts a notification in the bell of the Owner and Admin, until it is renewed", async () => {
    const { h, awa, lea } = await atelier();
    await db.insert(githubInstallations).values({
      organizationId: "org-a",
      installationId: 42,
      accountLogin: "acme",
      accountType: "Organization",
    });
    expect((await awa.notifications.list({ limit: 20 })).items).toHaveLength(0);
    expect(await markGithubTokenExpired(db, { organizationId: "org-a", installationId: 42 })).toBe(
      true,
    );
    const bell = await awa.notifications.list({ limit: 20 });
    expect(bell.unread).toBe(1);
    expect(bell.items[0]).toMatchObject({
      app: "settings",
      path: "/github",
      read: false,
      message: { key: "kit.notification.githubExpired" },
    });
    // Settings says which installation to renew; a designer is not told.
    expect((await awa.settings.getGithub()).installations[0]?.tokenExpiredAt).toEqual(
      expect.any(String),
    );
    expect((await lea.notifications.list({ limit: 20 })).items).toHaveLength(0);
    // Installing the app again, back from GitHub, clears it.
    const github: GithubAccess = {
      installUrl: (state) => `https://github.com/apps/koklo/installations/new?state=${state}`,
      verifyInstallation: async (_code, installationId) => ({
        installationId,
        accountLogin: "acme",
        accountType: "Organization",
      }),
      listRepos: async () => [],
    };
    const renewing = harness(db, { as: byHeader, gitMode: "github", github });
    const { url } = await clientOf(renewing, {
      "x-test-user": "awa",
    }).settings.startGithubInstall();
    const state = new URL(url).searchParams.get("state") ?? "";
    const back = await renewing.app.fetch(
      new Request(`${PUBLIC_URL}/api/github/callback?state=${state}&installation_id=42&code=c`, {
        headers: { "x-test-user": "awa" },
      }),
    );
    expect(new URL(back.headers.get("location") ?? "").searchParams.get("github")).toBe("ok");
    expect(
      (await clientOf(h, { "x-test-user": "awa" }).settings.getGithub()).installations[0]
        ?.tokenExpiredAt,
    ).toBeNull();
    // A later expiry tells again.
    expect(await markGithubTokenExpired(db, { organizationId: "org-a", installationId: 42 })).toBe(
      true,
    );
    // Installed again under a new installation id: the old mark does not keep asking for a renewal.
    const again = await clientOf(renewing, { "x-test-user": "awa" }).settings.startGithubInstall();
    const nextState = new URL(again.url).searchParams.get("state") ?? "";
    await renewing.app.fetch(
      new Request(
        `${PUBLIC_URL}/api/github/callback?state=${nextState}&installation_id=77&code=c`,
        { headers: { "x-test-user": "awa" } },
      ),
    );
    const installations = (await clientOf(h, { "x-test-user": "awa" }).settings.getGithub())
      .installations;
    expect(installations.map((item) => item.installationId).sort()).toEqual([42, 77]);
    expect(installations.every((item) => item.tokenExpiredAt === null)).toBe(true);
  });

  it("projects.list gives the Owner and the designer the Product space's projects, and the client none", async () => {
    const { awa, lea, marie } = await atelier();
    const space = await defaultSpaceOf(db, "org-a", productSpace);
    await db.insert(projects).values(
      ["Portail de réservation", "Site vitrine"].map((name, index) => ({
        organizationId: "org-a",
        spaceId: space.id,
        name,
        repoOwner: "atelier",
        repoName: `repo-${index}`,
      })),
    );
    const names = ["Portail de réservation", "Site vitrine"];
    expect((await awa.projects.list()).map((project) => project.name)).toEqual(names);
    expect((await lea.projects.list()).map((project) => project.name)).toEqual(names);
    expect(await marie.projects.list()).toEqual([]);
  });
});
