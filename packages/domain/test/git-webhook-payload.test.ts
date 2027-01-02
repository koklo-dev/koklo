import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import type {
  CheckWebhook,
  InstallationWebhook,
  InstallationWebhookAction,
  NormalizedWebhook,
  OtherWebhook,
  PullRequestReviewWebhook,
  PullRequestWebhook,
  PushWebhook,
  WebhookAccount,
  WebhookActor,
  WebhookDeliveryErrorCode,
  WebhookDeliveryJob,
} from "../src/index.ts";
import * as domain from "../src/index.ts";

/**
 * TK-45a: types of normalized webhook payloads (provider-neutral, without any personal commit
 * data), constants of queue / keys / error codes / retention. Expected file:
 * `packages/domain/src/git-webhook-payload.ts`, re-exported by `index.ts`. `WEBHOOK_EVENTS` does not change.
 */
const srcFile = resolve(import.meta.dirname, "../src/git-webhook-payload.ts");

const push: PushWebhook = {
  event: "push",
  deliveryId: "11111111-2222-4333-8444-555555555555",
  installationId: "4242",
  repositoryId: "9001",
  ref: "refs/heads/cadrage",
  branch: "cadrage",
  before: "a".repeat(40),
  after: "b".repeat(40),
  created: false,
  deleted: false,
  forced: false,
};
const installation: InstallationWebhook = {
  event: "installation",
  deliveryId: "11111111-2222-4333-8444-555555555556",
  action: "suspend",
  installationId: "4242",
  account: { externalId: "77", login: "acme", kind: "organization" },
};

describe("TK-45a file and exports of the domain", () => {
  it("git-webhook-payload.ts exists and only imports relative files (pure domain)", () => {
    const source = readFileSync(srcFile, "utf8");
    const imports = [...source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map(
      (m) => m[1] as string,
    );
    for (const spec of imports) expect(spec.startsWith("./"), spec).toBe(true);
    expect(source).not.toMatch(/node:crypto|createHmac|timingSafeEqual/);
  });

  it("index.ts re-exports the file", () => {
    expect(readFileSync(resolve(import.meta.dirname, "../src/index.ts"), "utf8")).toContain(
      'export * from "./git-webhook-payload.ts";',
    );
  });

  it("WEBHOOK_EVENTS stays unchanged (8 events, frozen)", () => {
    expect([...domain.WEBHOOK_EVENTS]).toEqual([
      "installation",
      "push",
      "pull_request",
      "pull_request_review",
      "check_suite",
      "check_run",
      "workflow_run",
      "deployment_status",
    ]);
    expect(Object.isFrozen(domain.WEBHOOK_EVENTS)).toBe(true);
  });
});

describe("TK-45a shapes of the normalized payloads (types)", () => {
  it("PushWebhook: identifiers, ref, branch, before/after, created/deleted/forced", () => {
    expectTypeOf(push).toHaveProperty("deliveryId").toEqualTypeOf<string>();
    expectTypeOf(push).toHaveProperty("installationId").toEqualTypeOf<string>();
    expectTypeOf(push).toHaveProperty("repositoryId").toEqualTypeOf<string>();
    expectTypeOf(push).toHaveProperty("ref").toEqualTypeOf<string>();
    expectTypeOf(push).toHaveProperty("branch").toEqualTypeOf<string | null>();
    expectTypeOf(push).toHaveProperty("before").toEqualTypeOf<string>();
    expectTypeOf(push).toHaveProperty("after").toEqualTypeOf<string>();
    expectTypeOf(push).toHaveProperty("created").toEqualTypeOf<boolean>();
    expectTypeOf(push).toHaveProperty("deleted").toEqualTypeOf<boolean>();
    expectTypeOf(push).toHaveProperty("forced").toEqualTypeOf<boolean>();
    expect(push.event).toBe("push");
  });

  it("PushWebhook carries no commits, authors, emails, messages or sender", () => {
    for (const key of [
      "commits",
      "head_commit",
      "author",
      "authors",
      "email",
      "pusher",
      "sender",
    ]) {
      expectTypeOf<PushWebhook>().not.toHaveProperty(key);
    }
    expect(Object.keys(push).sort()).toEqual(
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
});

describe("TK-45a shapes of the normalized payloads (types), continued", () => {
  it("InstallationWebhook: closed action, installation, owner account", () => {
    expectTypeOf<InstallationWebhookAction>().toEqualTypeOf<
      "created" | "deleted" | "suspend" | "unsuspend" | "new_permissions_accepted"
    >();
    expectTypeOf(installation).toHaveProperty("account").toEqualTypeOf<WebhookAccount>();
    expectTypeOf<WebhookAccount>().toEqualTypeOf<{
      readonly externalId: string;
      readonly login: string;
      readonly kind: "user" | "organization";
    }>();
    expectTypeOf<InstallationWebhook>().not.toHaveProperty("sender");
  });

  it("OtherWebhook: minimal envelope, without body", () => {
    expectTypeOf<OtherWebhook>().toHaveProperty("action").toEqualTypeOf<string | null>();
    expectTypeOf<OtherWebhook>().toHaveProperty("installationId").toEqualTypeOf<string | null>();
    expectTypeOf<OtherWebhook>().toHaveProperty("repositoryId").toEqualTypeOf<string | null>();
    expectTypeOf<OtherWebhook>().not.toHaveProperty("payload");
    expectTypeOf<OtherWebhook["event"]>().toEqualTypeOf<"workflow_run" | "deployment_status">();
  });

  it("KO-907: pull requests, reviews and checks carry what the tickets read, by login only", () => {
    expectTypeOf<PullRequestWebhook["pullRequest"]>()
      .toHaveProperty("headBranch")
      .toEqualTypeOf<string>();
    expectTypeOf<PullRequestWebhook["pullRequest"]>().not.toHaveProperty("body");
    expectTypeOf<PullRequestReviewWebhook["review"]["reviewer"]>().toEqualTypeOf<WebhookActor>();
    expectTypeOf<WebhookActor>().toEqualTypeOf<{ readonly login: string; readonly bot: boolean }>();
    expectTypeOf<CheckWebhook["event"]>().toEqualTypeOf<"check_run" | "check_suite">();
    expect([...domain.WEBHOOK_REVIEW_STATES]).toEqual([
      "approved",
      "changes_requested",
      "commented",
      "dismissed",
    ]);
  });

  it("NormalizedWebhook is the union of the shapes, discriminated by event", () => {
    expectTypeOf<NormalizedWebhook>().toEqualTypeOf<
      | PushWebhook
      | InstallationWebhook
      | PullRequestWebhook
      | PullRequestReviewWebhook
      | CheckWebhook
      | OtherWebhook
    >();
  });

  it("WebhookDeliveryJob only carries the row identifier", () => {
    expectTypeOf<WebhookDeliveryJob>().toEqualTypeOf<{ readonly deliveryId: string }>();
  });
});

describe("TK-45a queue constants, keys and error codes", () => {
  it("queue names", () => {
    expect(domain.WEBHOOK_DELIVERY_QUEUE).toBe("webhook-delivery");
    expect(domain.WEBHOOK_PURGE_QUEUE).toBe("webhook-purge");
  });

  it("serialization key: installation:<id> and push:<repo>:<ref>", () => {
    expect(domain.webhookDeliverySingletonKey(installation)).toBe("installation:4242");
    expect(domain.webhookDeliverySingletonKey(push)).toBe("push:9001:refs/heads/cadrage");
  });

  it("two branches have two keys, the same branch the same one, two repositories two keys", () => {
    const other = { ...push, ref: "refs/heads/feat/x", branch: "feat/x" };
    const otherRepo = { ...push, repositoryId: "9002" };
    expect(domain.webhookDeliverySingletonKey(other)).not.toBe(
      domain.webhookDeliverySingletonKey(push),
    );
    expect(domain.webhookDeliverySingletonKey(otherRepo)).not.toBe(
      domain.webhookDeliverySingletonKey(push),
    );
    expect(domain.webhookDeliverySingletonKey({ ...push, after: "c".repeat(40) })).toBe(
      domain.webhookDeliverySingletonKey(push),
    );
  });
});

describe("TK-45a error codes, actions and limits", () => {
  it("delivery error codes: closed list, frozen, in parsing order", () => {
    expect([...domain.WEBHOOK_DELIVERY_ERROR_CODES]).toEqual([
      "invalid_payload",
      "unknown_installation",
      "unknown_repo",
      "repo_not_found",
      "provider_unavailable",
      "provider_auth_expired",
      "provider_rate_limited",
      "spec_too_large",
      "internal",
    ]);
    expect(Object.isFrozen(domain.WEBHOOK_DELIVERY_ERROR_CODES)).toBe(true);
    expectTypeOf<WebhookDeliveryErrorCode>().toEqualTypeOf<
      (typeof domain.WEBHOOK_DELIVERY_ERROR_CODES)[number]
    >();
  });

  it("known installation actions: frozen list", () => {
    expect([...domain.INSTALLATION_WEBHOOK_ACTIONS]).toEqual([
      "created",
      "deleted",
      "suspend",
      "unsuspend",
      "new_permissions_accepted",
    ]);
    expect(Object.isFrozen(domain.INSTALLATION_WEBHOOK_ACTIONS)).toBe(true);
  });

  it("retention: 30 days by default, bounds 1 to 365", () => {
    expect(domain.WEBHOOK_RETENTION_DAYS_DEFAULT).toBe(30);
    expect(domain.WEBHOOK_RETENTION_DAYS_MIN).toBe(1);
    expect(domain.WEBHOOK_RETENTION_DAYS_MAX).toBe(365);
  });

  it("body cap: 5 MiB", () => {
    expect(domain.WEBHOOK_MAX_BODY_BYTES).toBe(5 * 1024 * 1024);
  });
});
