/**
 * Pure rules of a ticket's session (sprint 9, KO-906): the agent that took a ticket reports its steps, in its own
 * words or as a known step, and GitHub adds the ones it sees (a push on the ticket's branch, KO-907). A step is stored
 * as a message key and its parameters (rendered in each reader's language) or as the agent's own words.
 */
import type { MessageRef } from "@koklo/kit";
import { ticketKey } from "./tickets.ts";

/** The product an agent is (KO-909 stores it on the agent token). */
export const AGENT_CLIENTS = ["claude-code", "codex", "cursor", "other"] as const;
export type AgentClient = (typeof AGENT_CLIENTS)[number];

/** A session is `working` while its agent builds the ticket, `ended` once it said it stopped. */
export const SESSION_STATES = ["working", "ended"] as const;

/** Who added a step: the agent itself, GitHub (a push, KO-907) or Koklo (the brief read, KO-1285). */
export const STEP_SOURCES = ["agent", "github", "koklo"] as const;
export type StepSource = (typeof STEP_SOURCES)[number];

/** The steps an agent reports by name (`tickets.report`); reading the brief is noted by Koklo itself. */
export const KNOWN_STEPS = ["branch", "tests_written", "tests_passing", "pull_request"] as const;
export type KnownStep = (typeof KNOWN_STEPS)[number];

/** How long the agent's own words may be. */
export const STEP_WORDS_MAX = 200;

/**
 * The product an agent token names, until KO-909 stores it on the token: its name as the person gave it (`Claude Code
 * sur mon MacBook`).
 */
export function clientOfName(name: string): AgentClient {
  const words = name.toLowerCase();
  if (/claude/.test(words)) return "claude-code";
  if (/codex/.test(words)) return "codex";
  if (/cursor/.test(words)) return "cursor";
  return "other";
}

/** What a known step says, with the facts it needs: the branch, the tests written, the pull request's number. */
export interface KnownStepFacts {
  readonly branch?: string | undefined;
  readonly count?: number | undefined;
  readonly number?: number | undefined;
}

/**
 * The message of a known step, or the fact it misses (`branch` without a branch is the ticket's own branch, given by
 * the caller): `A créé la branche tk-110-acompte`, `A écrit 9 tests, un par critère`, `Tous les tests passent sur sa
 * machine`, `A ouvert la pull request #42 et demandé une relecture`.
 */
export function knownStepMessage(
  step: KnownStep,
  facts: KnownStepFacts,
): MessageRef | { readonly missing: "count" | "number" } {
  switch (step) {
    case "branch":
      return { key: "tickets.step.branch", params: { branch: facts.branch ?? "" } };
    case "tests_written":
      return facts.count === undefined
        ? { missing: "count" }
        : { key: "tickets.step.testsWritten", params: { count: facts.count } };
    case "tests_passing":
      return { key: "tickets.step.testsPassing" };
    case "pull_request":
      return facts.number === undefined
        ? { missing: "number" }
        : { key: "tickets.step.pullRequest", params: { number: facts.number } };
  }
}

/** `A lu TK-110 : 3 fonctionnalités, 9 critères et l’écran S-06` (or without screen), noted when an agent reads it. */
export function readBriefMessage(facts: {
  readonly number: number;
  readonly features: number;
  readonly criteria: number;
  readonly screen: string | null;
}): MessageRef {
  const params = {
    key: ticketKey(facts.number),
    features: facts.features,
    criteria: facts.criteria,
  };
  return facts.screen
    ? { key: "tickets.step.readBrief", params: { ...params, screen: facts.screen } }
    : { key: "tickets.step.readBriefNoScreen", params };
}

/**
 * The ticket a branch belongs to (`tk-110-acompte` → 110), the way GitHub's pushes are matched to a ticket (KO-907);
 * null for a branch that follows no ticket.
 */
export function ticketOfBranch(branch: string): number | null {
  const found = /^(?:refs\/heads\/)?tk-(\d{1,9})(?:-|$)/i.exec(branch);
  return found ? Number(found[1]) : null;
}
