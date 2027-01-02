import { WEBHOOK_EVENTS } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { InvalidWebhookPayloadError, normalizeWebhook } from "../src/index.ts";
import {
  checkPayload,
  DELIVERY_ID,
  installationPayload,
  otherPayload,
  PERSONAL,
  pullRequestPayload,
  pushPayload,
  reviewPayload,
  SHA_AFTER,
  SHA_BEFORE,
} from "./support/webhook-payloads.ts";

/**
 * TK-45a: `normalizeWebhook` (connectors/github/src/webhook-normalize.ts, exported by index.ts).
 *   normalizeWebhook(event: string, deliveryId: string, payload: unknown): NormalizedWebhook
 * (types from `@koklo/domain`). Throws `InvalidWebhookPayloadError` (code "invalid_payload", field
 * `reason`: "unsupported_event" | "malformed_payload") for an event outside `WEBHOOK_EVENTS`
 * (ping, star...) or an invalid shape; the message never contains a value of the payload.
 * The result contains NO personal data: only the contract's fields.
 */
const normalize = (event: string, payload: unknown, deliveryId = DELIVERY_ID) =>
  normalizeWebhook(event, deliveryId, payload);
const malformed = (event: string, payload: unknown) => {
  try {
    normalize(event, payload);
  } catch (error) {
    return error;
  }
  return undefined;
};

describe("TK-45a push", () => {
  it("normalizes a real payload to exactly the contract's fields", () => {
    expect(normalize("push", pushPayload())).toEqual({
      event: "push",
      deliveryId: DELIVERY_ID,
      installationId: "4242",
      repositoryId: "9001",
      ref: "refs/heads/cadrage",
      branch: "cadrage",
      before: SHA_BEFORE,
      after: SHA_AFTER,
      created: false,
      deleted: false,
      forced: false,
    });
  });

  it("numeric identifiers become strings; repository.id, never full_name", () => {
    const result = normalize("push", pushPayload());
    expect(result).toMatchObject({ repositoryId: "9001", installationId: "4242" });
    expect(JSON.stringify(result)).not.toContain("acme/specs");
  });

  it("branch with slashes: the full name after refs/heads/", () => {
    expect(normalize("push", pushPayload({ ref: "refs/heads/feat/tk-45/x" }))).toMatchObject({
      ref: "refs/heads/feat/tk-45/x",
      branch: "feat/tk-45/x",
    });
  });

  it("a tag has no branch (branch = null), the ref is kept", () => {
    expect(normalize("push", pushPayload({ ref: "refs/tags/v1.0.0" }))).toMatchObject({
      ref: "refs/tags/v1.0.0",
      branch: null,
    });
  });

  it("a ref outside refs/heads/ and refs/tags/ has no branch either", () => {
    expect(normalize("push", pushPayload({ ref: "refs/pull/12/head" }))).toMatchObject({
      branch: null,
    });
  });

  it("created, deleted and forced are copied as is", () => {
    expect(
      normalize("push", pushPayload({ created: true, deleted: false, forced: false })),
    ).toMatchObject({ created: true, deleted: false, forced: false });
    expect(
      normalize("push", pushPayload({ created: false, deleted: true, forced: false })),
    ).toMatchObject({ created: false, deleted: true, forced: false });
    expect(
      normalize("push", pushPayload({ created: false, deleted: false, forced: true })),
    ).toMatchObject({ created: false, deleted: false, forced: true });
  });

  it("branch deletion: after = 40 zeros accepted", () => {
    const zeros = "0".repeat(40);
    expect(
      normalize("push", pushPayload({ deleted: true, after: zeros, ref: "refs/heads/old" })),
    ).toMatchObject({ deleted: true, after: zeros });
  });

  it("64-character SHA-256 fingerprints accepted", () => {
    const long = "ab".repeat(32);
    expect(normalize("push", pushPayload({ before: long, after: long }))).toMatchObject({
      before: long,
      after: long,
    });
  });

  it("the given delivery identifier is used, not one from a header of the payload", () => {
    expect(normalize("push", pushPayload(), "99999999-0000-4000-8000-000000000000")).toMatchObject({
      deliveryId: "99999999-0000-4000-8000-000000000000",
    });
  });
});

describe("TK-45a installation", () => {
  it.each(["created", "deleted", "suspend", "unsuspend", "new_permissions_accepted"] as const)(
    "action %s",
    (action) => {
      expect(normalize("installation", installationPayload(action))).toEqual({
        event: "installation",
        deliveryId: DELIVERY_ID,
        action,
        installationId: "4242",
        account: { externalId: "77", login: "acme", kind: "organization" },
      });
    },
  );

  it("a user account gives kind = user", () => {
    const payload = installationPayload("created");
    const installation = payload.installation as { account: Record<string, unknown> };
    installation.account = { login: "bob", id: 5, type: "User" };
    expect(normalize("installation", payload)).toMatchObject({
      account: { externalId: "5", login: "bob", kind: "user" },
    });
  });

  it("an unknown account type is refused", () => {
    const payload = installationPayload("created");
    (payload.installation as { account: Record<string, unknown> }).account = {
      login: "x",
      id: 5,
      type: "Enterprise",
    };
    expect(malformed("installation", payload)).toBeInstanceOf(InvalidWebhookPayloadError);
  });

  it("an unknown action is refused", () => {
    expect(malformed("installation", installationPayload("transferred"))).toBeInstanceOf(
      InvalidWebhookPayloadError,
    );
  });
});

describe("TK-45a other events: minimal envelope without a body", () => {
  const others = ["workflow_run", "deployment_status"] as const;

  it.each(others)(
    "%s: { event, deliveryId, action, installationId, repositoryId } only",
    (event) => {
      expect(normalize(event, otherPayload("opened"))).toEqual({
        event,
        deliveryId: DELIVERY_ID,
        action: "opened",
        installationId: "4242",
        repositoryId: "9001",
      });
    },
  );

  it("missing action, installation and repository give null", () => {
    expect(normalize("deployment_status", { deployment_status: { id: 1 } })).toEqual({
      event: "deployment_status",
      deliveryId: DELIVERY_ID,
      action: null,
      installationId: null,
      repositoryId: null,
    });
    expect(normalize("workflow_run", otherPayload(null))).toMatchObject({ action: null });
  });
});

describe("KO-907 pull requests, reviews and checks", () => {
  const repository = { id: "9001", fullName: "acme/specs" };

  it("a pull request: number, title, head branch and commit, base, state, merged, author's login", () => {
    expect(normalize("pull_request", pullRequestPayload())).toEqual({
      event: "pull_request",
      deliveryId: DELIVERY_ID,
      action: "opened",
      installationId: "4242",
      repository,
      pullRequest: {
        number: 42,
        title: "Payer l’acompte (TK-110)",
        headBranch: "tk-110-acompte",
        headSha: SHA_AFTER,
        base: "develop",
        state: "open",
        merged: false,
        author: { login: "moussa-k", bot: false },
      },
    });
  });

  it("a merged pull request, and one opened by a bot", () => {
    const merged = normalize(
      "pull_request",
      pullRequestPayload("closed", { state: "closed", merged: true }),
    );
    expect(merged).toMatchObject({ pullRequest: { state: "closed", merged: true } });
    const bot = normalize(
      "pull_request",
      pullRequestPayload("opened", { user: { login: "dependabot[bot]", type: "Bot" } }),
    );
    expect(bot).toMatchObject({ pullRequest: { author: { login: "dependabot[bot]", bot: true } } });
  });

  it("a pull request without a head commit or a state is malformed", () => {
    expect(
      malformed("pull_request", pullRequestPayload("opened", { head: { ref: "x" } })),
    ).toBeInstanceOf(InvalidWebhookPayloadError);
    expect(
      malformed("pull_request", pullRequestPayload("opened", { state: "draft" })),
    ).toBeInstanceOf(InvalidWebhookPayloadError);
    expect(malformed("pull_request", otherPayload())).toBeInstanceOf(InvalidWebhookPayloadError);
  });

  it("a review: its state in lower case, the reviewer's login, whether a bot or an app left it", () => {
    expect(normalize("pull_request_review", reviewPayload())).toEqual({
      event: "pull_request_review",
      deliveryId: DELIVERY_ID,
      action: "submitted",
      installationId: "4242",
      repository,
      pullRequest: { number: 42, title: "Payer l’acompte (TK-110)", headBranch: "tk-110-acompte" },
      review: { state: "approved", reviewer: { login: "awa", bot: false }, commitSha: SHA_AFTER },
    });
    const app = normalize(
      "pull_request_review",
      reviewPayload({ performed_via_github_app: { slug: "reviewer-app" } }),
    );
    expect(app).toMatchObject({ review: { reviewer: { login: "awa", bot: true } } });
    expect(malformed("pull_request_review", reviewPayload({ state: "weird" }))).toBeInstanceOf(
      InvalidWebhookPayloadError,
    );
  });

  it("a check run and a check suite: name, head commit, status, conclusion, app, linked pull requests", () => {
    expect(normalize("check_run", checkPayload("check_run"))).toEqual({
      event: "check_run",
      deliveryId: DELIVERY_ID,
      action: "completed",
      installationId: "4242",
      repository,
      check: {
        name: "test",
        headSha: SHA_AFTER,
        status: "completed",
        conclusion: "success",
        app: "github-actions",
      },
      pullRequests: [42],
    });
    expect(
      normalize("check_suite", checkPayload("check_suite", { conclusion: null })),
    ).toMatchObject({
      event: "check_suite",
      check: { name: "GitHub Actions", conclusion: null },
    });
    expect(malformed("check_run", { check_run: { id: 1 } })).toBeInstanceOf(
      InvalidWebhookPayloadError,
    );
  });
});

describe("TK-45a ignored events: typed refusal", () => {
  it.each([
    "ping",
    "star",
    "issues",
    "repository",
    "installation_repositories",
    "",
    "PUSH",
    "push ",
  ])("event %j", (event) => {
    const error = malformed(event, pushPayload()) as InvalidWebhookPayloadError;
    expect(error).toBeInstanceOf(InvalidWebhookPayloadError);
    expect(error.code).toBe("invalid_payload");
    expect(error.reason).toBe("unsupported_event");
  });
});

describe("TK-45a malformed payload: InvalidWebhookPayloadError", () => {
  const without = (key: string, base = pushPayload()) => {
    const copy = { ...base };
    delete copy[key];
    return copy;
  };
  const repoWithout = (key: string) => {
    const base = pushPayload();
    const repository = { ...(base.repository as Record<string, unknown>) };
    delete repository[key];
    return { ...base, repository };
  };

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["une chaîne", "push"],
    ["un nombre", 42],
    ["un tableau", [pushPayload()]],
    ["un booléen", true],
  ])("payload that is not an object (%s), for each event", (_label, payload) => {
    for (const event of WEBHOOK_EVENTS) {
      expect(malformed(event, payload), event).toBeInstanceOf(InvalidWebhookPayloadError);
    }
  });

  it.each([
    ["ref absente", without("ref")],
    ["ref vide", pushPayload({ ref: "" })],
    ["ref non chaîne", pushPayload({ ref: 12 })],
    ["before absent", without("before")],
    ["after absent", without("after")],
    ["after non hexadécimal", pushPayload({ after: "z".repeat(40) })],
    ["after de mauvaise longueur", pushPayload({ after: "a".repeat(39) })],
    ["after non chaîne", pushPayload({ after: 123 })],
    ["created absent", without("created")],
    ["deleted non booléen", pushPayload({ deleted: "false" })],
    ["forced absent", without("forced")],
    ["repository absent", without("repository")],
    ["repository non objet", pushPayload({ repository: "acme/specs" })],
    ["repository.id absent", repoWithout("id")],
    ["repository.id nul", pushPayload({ repository: { id: null } })],
    ["repository.id négatif", pushPayload({ repository: { id: -1 } })],
    ["repository.id nul (0)", pushPayload({ repository: { id: 0 } })],
    ["repository.id fractionnaire", pushPayload({ repository: { id: 1.5 } })],
    ["repository.id hors entier sûr", pushPayload({ repository: { id: 2 ** 60 } })],
    ["repository.id NaN", pushPayload({ repository: { id: Number.NaN } })],
    ["repository.id objet", pushPayload({ repository: { id: { n: 1 } } })],
    ["installation absente", without("installation")],
    ["installation.id absent", pushPayload({ installation: {} })],
    ["installation.id non entier", pushPayload({ installation: { id: "abc" } })],
  ])("push : %s", (_label, payload) => {
    const error = malformed("push", payload) as InvalidWebhookPayloadError;
    expect(error).toBeInstanceOf(InvalidWebhookPayloadError);
    expect(error.name).toBe("InvalidWebhookPayloadError");
    expect(error.code).toBe("invalid_payload");
    expect(error.reason).toBe("malformed_payload");
    expect(error.event).toBe("push");
  });

  it.each([
    [
      "action absente",
      (() => {
        const p = installationPayload("created");
        delete p.action;
        return p;
      })(),
    ],
    ["action non chaîne", installationPayload("created", { action: 3 })],
    [
      "installation absente",
      (() => {
        const p = installationPayload("created");
        delete p.installation;
        return p;
      })(),
    ],
    [
      "installation.id absent",
      installationPayload("created", {
        installation: { account: { id: 1, login: "a", type: "User" } },
      }),
    ],
    ["account absent", installationPayload("created", { installation: { id: 1 } })],
    [
      "account.login absent",
      installationPayload("created", { installation: { id: 1, account: { id: 1, type: "User" } } }),
    ],
    [
      "account.id absent",
      installationPayload("created", {
        installation: { id: 1, account: { login: "a", type: "User" } },
      }),
    ],
  ])("installation : %s", (_label, payload) => {
    const error = malformed("installation", payload) as InvalidWebhookPayloadError;
    expect(error).toBeInstanceOf(InvalidWebhookPayloadError);
    expect(error.reason).toBe("malformed_payload");
    expect(error.event).toBe("installation");
  });

  it("empty delivery identifier: refused", () => {
    expect(typeof InvalidWebhookPayloadError).toBe("function");
    expect(() => normalizeWebhook("push", "", pushPayload())).toThrow(InvalidWebhookPayloadError);
  });

  it("the error message repeats no value of the payload", () => {
    const payload = pushPayload({ ref: 12, secretish: "VALUE-SENTINEL-98765" });
    const error = malformed("push", payload) as Error;
    expect(error).toBeInstanceOf(InvalidWebhookPayloadError);
    for (const surface of [
      error.message,
      String(error),
      JSON.stringify(error),
      error.stack ?? "",
    ]) {
      expect(surface).not.toContain("VALUE-SENTINEL-98765");
      expect(surface).not.toContain(PERSONAL.authorEmail);
      expect(surface).not.toContain(SHA_AFTER);
    }
  });
});

describe("TK-45a unexpected fields ignored, huge payloads, no personal data", () => {
  const PERSONAL_VALUES = Object.values(PERSONAL);

  it("no personal field (authors, emails, sender, avatars) in push", () => {
    const text = JSON.stringify(normalize("push", pushPayload()));
    for (const value of PERSONAL_VALUES) expect(text).not.toContain(value);
    expect(text).not.toMatch(/@|avatar|author|committer|pusher|sender|message|commit/i);
  });

  it("no personal field in installation (the account only gives id, login, type)", () => {
    const result = normalize("installation", installationPayload("suspend"));
    const text = JSON.stringify(result);
    for (const value of PERSONAL_VALUES) expect(text).not.toContain(value);
    expect(Object.keys((result as { account: object }).account).sort()).toEqual([
      "externalId",
      "kind",
      "login",
    ]);
    expect(text).not.toMatch(/suspended_by|sender|permissions|repositories/);
  });

  it("no personal field in the other events", () => {
    const text = JSON.stringify(normalize("workflow_run", otherPayload()));
    for (const value of PERSONAL_VALUES) expect(text).not.toContain(value);
    expect(text).not.toContain("SENTINEL");
  });

  it("KO-907: no body, email, avatar or commit in pull requests, reviews and checks, only logins", () => {
    for (const text of [
      JSON.stringify(normalize("pull_request", pullRequestPayload())),
      JSON.stringify(normalize("pull_request_review", reviewPayload())),
      JSON.stringify(normalize("check_run", checkPayload("check_run"))),
      JSON.stringify(normalize("check_suite", checkPayload("check_suite"))),
    ]) {
      for (const value of PERSONAL_VALUES) expect(text).not.toContain(value);
      expect(text).not.toContain("SENTINEL");
      expect(text).not.toMatch(/email|avatar|body|message/i);
    }
  });

  it("unknown fields at every level have no effect on the result", () => {
    const baseline = normalize("push", pushPayload());
    const noisy = pushPayload({
      surprise: { deep: [1, 2, 3] },
      repository: { id: 9001, extra: { a: 1 }, owner: { email: PERSONAL.authorEmail } },
      installation: { id: 4242, unexpected: true },
    });
    expect(normalize("push", noisy)).toEqual(baseline);
  });

  it("a huge payload (20,000 commits, 1 MiB strings) gives a tiny result, fast", () => {
    const huge = "x".repeat(1024 * 1024);
    const commits = Array.from({ length: 20_000 }, (_, i) => ({
      id: String(i),
      message: huge.slice(0, 64),
      author: { name: huge.slice(0, 32), email: `${i}@example.invalid` },
    }));
    const payload = pushPayload({ commits, head_commit: { message: huge }, note: huge });

    const started = Date.now();
    const result = normalize("push", payload);

    expect(Date.now() - started).toBeLessThan(2_000);
    expect(JSON.stringify(result).length).toBeLessThan(1_000);
  });

  it("does not modify the received payload", () => {
    const payload = pushPayload();
    const snapshot = JSON.stringify(payload);
    normalize("push", payload);
    expect(JSON.stringify(payload)).toBe(snapshot);
  });

  it("a __proto__ or constructor key in the payload pollutes neither the result nor the prototypes", () => {
    const payload = JSON.parse(
      `{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},` +
        `"ref":"refs/heads/cadrage","before":"${SHA_BEFORE}","after":"${SHA_AFTER}",` +
        `"created":false,"deleted":false,"forced":false,"repository":{"id":9001},"installation":{"id":4242}}`,
    );
    const result = normalize("push", payload);
    expect((result as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(result).sort()).toEqual(
      [
        "after",
        "before",
        "branch",
        "created",
        "deleted",
        "deliveryId",
        "event",
        "forced",
        "installationId",
        "ref",
        "repositoryId",
      ].sort(),
    );
  });

  it("the result is independent of the payload (copied values, no reference)", () => {
    const payload = installationPayload("created");
    const result = normalize("installation", payload) as { account: object };
    expect(result.account).not.toBe((payload.installation as { account: object }).account);
  });
});
