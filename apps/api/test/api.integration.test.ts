import type { PlatformContract, Role } from "@koklo/contract";
import { type Database, githubInstallations, llmCredentials } from "@koklo/db";
import { llmCredentialAad } from "@koklo/llm";
import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import type { GithubAccess } from "../src/github-app.ts";
import { grantLegacyRole } from "../src/spaces.ts";
import { cipher, freshDatabase, type Harness, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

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

    const created = await h.app.fetch(
      new Request(`${PUBLIC_URL}/api/auth/organization/create`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: PUBLIC_URL, cookie },
        body: JSON.stringify({ name: "Atelier Jo", slug: "atelier-jo" }),
      }),
    );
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
      repoOwner: "acme",
      repoName: "demo",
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
      repoOwner: "acme",
      repoName: "demo",
    });
    expect(await codeOf(dev.projects.create({ name: "X", repoOwner: "a", repoName: "b" }))).toBe(
      "FORBIDDEN",
    );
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
  it("encrypted in the database, bound to the organization and the provider, never sent back", async () => {
    await seedMemberWithGrant({ id: "alice", name: "Alice" }, { id: "org-a", role: "owner" });
    await seedMemberWithGrant({ id: "dev", name: "Dev" }, { id: "org-a", role: "dev" });
    person("alice", "org-a", "owner");
    person("dev", "org-a", "dev");
    const h = harness(db, { as: byHeader });
    const owner = clientOf(h, { "x-test-user": "alice" });

    const saved = await owner.settings.saveLlmKey({
      provider: "anthropic",
      apiKey: "sk-ant-secret-1234",
      defaultModel: "claude-opus-5-5",
    });
    expect(saved).toMatchObject({ provider: "anthropic", hint: "1234", invalidated: false });
    expect(JSON.stringify(await owner.settings.listLlmKeys())).not.toContain("secret");

    const [row] = await db.select().from(llmCredentials);
    if (!row) throw new Error("ligne absente");
    expect(row.ciphertext.toString("utf8")).not.toContain("sk-ant");
    const secret = { ciphertext: row.ciphertext, nonce: row.nonce, keyVersion: row.keyVersion };
    expect(cipher.decrypt(secret, llmCredentialAad("org-a", "anthropic"))).toBe(
      "sk-ant-secret-1234",
    );
    expect(() => cipher.decrypt(secret, llmCredentialAad("org-b", "anthropic"))).toThrow();

    await owner.settings.saveLlmKey({ provider: "anthropic", apiKey: "sk-ant-autre-9999" });
    expect((await owner.settings.listLlmKeys()).map((key) => key.hint)).toEqual(["9999"]);

    const dev = clientOf(h, { "x-test-user": "dev" });
    expect(
      await codeOf(dev.settings.saveLlmKey({ provider: "openai", apiKey: "sk-openai-0000" })),
    ).toBe("FORBIDDEN");
    expect(
      await codeOf(
        owner.settings.saveLlmKey({ provider: "openai_compatible", apiKey: "sk-xxxx-0000" }),
      ),
    ).toBe("INVALID");
    await owner.settings.removeLlmKey({ provider: "anthropic" });
    expect(await owner.settings.listLlmKeys()).toEqual([]);
  });

  it("without an encryption key on the server: explicit refusal", async () => {
    await seedMemberWithGrant({ id: "alice", name: "Alice" }, { id: "org-a", role: "owner" });
    person("alice", "org-a", "owner");
    const h = harness(db, { as: byHeader, withCipher: false });
    const owner = clientOf(h, { "x-test-user": "alice" });
    expect(
      await codeOf(owner.settings.saveLlmKey({ provider: "openai", apiKey: "sk-openai-0000" })),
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
      await codeOf(alice.projects.create({ name: "Démo", repoOwner: "acme", repoName: "spec" })),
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
      { installationId: 42, accountLogin: "acme", accountType: "Organization" },
    ]);
    expect(await codeOf(mallory.settings.listGithubRepos({ installationId: 42 }))).toBe(
      "NOT_FOUND",
    );
    expect(
      await codeOf(
        alice.projects.create({
          name: "Démo",
          installationId: 42,
          repoOwner: "acme",
          repoName: "autre",
        }),
      ),
    ).toBe("INSTALLATION_REQUIRED");
    const project = await alice.projects.create({
      name: "Démo",
      installationId: 42,
      repoOwner: "acme",
      repoName: "spec",
    });
    expect(project.repoName).toBe("spec");
    expect(h.synced).toContain(project.id);
  });
});
