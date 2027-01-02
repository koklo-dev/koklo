import type { NormalizedWebhook } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { deliverToTickets, ticketsEventOf } from "../src/github-tickets.ts";

const repository = { id: "9001", fullName: "atelier/portail" };
const SHA = "b".repeat(40);

/** KO-907: what the tickets module reads of GitHub's normalized events. */
describe("GitHub's events for the tickets", () => {
  it("reduces a pull request, a review, a check and a push to the module's events", () => {
    const pullRequest = {
      number: 42,
      title: "Accueil (TK-101)",
      headBranch: "tk-101-accueil",
      headSha: SHA,
      base: "develop",
      state: "open",
      merged: false,
      author: { login: "moussa-k", bot: false },
    } as const;
    const base = { deliveryId: "d", action: "opened", installationId: "4242", repository };
    expect(ticketsEventOf({ event: "pull_request", ...base, pullRequest }, null)).toEqual({
      kind: "pull_request",
      repository: "atelier/portail",
      pullRequest,
    });
    expect(
      ticketsEventOf(
        {
          event: "pull_request_review",
          ...base,
          pullRequest: { number: 42, title: "x", headBranch: "tk-101-accueil" },
          review: { state: "approved", reviewer: { login: "awa", bot: false }, commitSha: SHA },
        },
        null,
      ),
    ).toEqual({
      kind: "review",
      repository: "atelier/portail",
      pullRequest: { number: 42 },
      review: { state: "approved", reviewer: { login: "awa", bot: false } },
    });
    const check = {
      name: "test",
      headSha: SHA,
      status: "completed",
      conclusion: "success",
      app: null,
    };
    expect(
      ticketsEventOf({ event: "check_suite", ...base, check, pullRequests: [42] }, null),
    ).toEqual({ kind: "check", repository: "atelier/portail", check, pullRequests: [42] });
    const push: NormalizedWebhook = {
      event: "push",
      deliveryId: "d",
      installationId: "4242",
      repositoryId: "9001",
      ref: "refs/heads/tk-101-accueil",
      branch: "tk-101-accueil",
      before: SHA,
      after: SHA,
      created: true,
      deleted: false,
      forced: false,
    };
    expect(ticketsEventOf(push, "atelier/portail")).toEqual({
      kind: "push",
      repository: "atelier/portail",
      branch: "tk-101-accueil",
      created: true,
      deleted: false,
    });
    expect(ticketsEventOf(push, null)).toBeNull();
    expect(
      ticketsEventOf(
        {
          event: "workflow_run",
          deliveryId: "d",
          action: null,
          installationId: null,
          repositoryId: null,
        },
        null,
      ),
    ).toBeNull();
  });

  it("an event the tickets do not read, or a malformed one, changes nothing and reads no project", async () => {
    const deps = { db: null, catalog: null, translator: null } as never;
    expect(await deliverToTickets(deps, "ping", "d", {})).toEqual([]);
    expect(await deliverToTickets(deps, "pull_request", "d", { action: "opened" })).toEqual([]);
    expect(await deliverToTickets(deps, "push", "d", { ref: "refs/tags/v1" })).toEqual([]);
  });
});
