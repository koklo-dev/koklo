import { PROPOSAL_MAX_ITEMS, type ProposalDepth } from "./depth.ts";

/** One thing Koklo proposes. `why` is what the "Pourquoi" of the card shows. */
export interface ProposalItem {
  readonly title: string;
  readonly body: string;
  readonly why: string;
}

/** What Koklo deliberately left aside, and why. */
export interface LeftOutItem {
  readonly title: string;
  readonly reason: string;
}

/** The structured output shared by every proposal of every module. */
export interface ProposalOutput {
  readonly items: readonly ProposalItem[];
  /** What Koklo needs to know to do better. */
  readonly questions: readonly string[];
  readonly leftOut: readonly LeftOutItem[];
}

/** Reason given to an item the model produced beyond the depth's limit: kept aside, not lost. */
export const OVER_LIMIT_REASON = "over-limit";

const MAX_TEXT = 4000;

/** JSON schema handed to the provider (`output: { kind: "json", schema }`). */
export const PROPOSAL_OUTPUT_SCHEMA: Readonly<Record<string, unknown>> = {
  type: "object",
  additionalProperties: false,
  required: ["items", "questions", "leftOut"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "body", "why"],
        properties: {
          title: { type: "string" },
          body: { type: "string" },
          why: { type: "string" },
        },
      },
    },
    questions: { type: "array", items: { type: "string" } },
    leftOut: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "reason"],
        properties: { title: { type: "string" }, reason: { type: "string" } },
      },
    },
  },
};

export class InvalidProposalOutputError extends Error {
  constructor() {
    super("The model's proposal does not have the expected shape.");
    this.name = "InvalidProposalOutputError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const textOf = (value: unknown): string => {
  if (typeof value !== "string") throw new InvalidProposalOutputError();
  return value.slice(0, MAX_TEXT);
};

const listOf = (value: unknown): readonly unknown[] => {
  if (!Array.isArray(value)) throw new InvalidProposalOutputError();
  return value;
};

/**
 * Checks a model's answer and applies the proportion rule in code, whatever the model did: at most 8 items by default,
 * 60 on request. Items beyond the limit go to `leftOut` (reason `over-limit`) instead of reaching the person.
 * The answer stays a proposal: a human accepts it before it becomes anything (vision §6.3).
 */
export function parseProposalOutput(raw: unknown, depth: ProposalDepth): ProposalOutput {
  if (!isRecord(raw)) throw new InvalidProposalOutputError();
  const all = listOf(raw.items).map((entry): ProposalItem => {
    if (!isRecord(entry)) throw new InvalidProposalOutputError();
    return { title: textOf(entry.title), body: textOf(entry.body), why: textOf(entry.why) };
  });
  const questions = listOf(raw.questions).map(textOf);
  const leftOut = listOf(raw.leftOut).map((entry): LeftOutItem => {
    if (!isRecord(entry)) throw new InvalidProposalOutputError();
    return { title: textOf(entry.title), reason: textOf(entry.reason) };
  });
  const max = PROPOSAL_MAX_ITEMS[depth];
  return {
    items: all.slice(0, max),
    questions,
    leftOut: [
      ...leftOut,
      ...all.slice(max).map(({ title }) => ({ title, reason: OVER_LIMIT_REASON })),
    ],
  };
}
