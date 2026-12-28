import {
  framePrompt,
  joinTrusted,
  type LlmBudget,
  type LlmOutputSpec,
  type LlmTrace,
  type Trusted,
  Untrusted,
  type Unvalidated,
  validateLlmOutput,
} from "@koklo/domain";
import { QUESTIONS_MAX, type RunMode } from "../domain/run.ts";
import { WHY_MAX } from "../domain/spec.ts";
import {
  commonInstructions,
  completeInstructions,
  essentialInstructions,
  featuresInstructions,
  furtherInstructions,
  groupsInstructions,
  questionsInstructions,
  writeIn,
} from "./instructions.ts";

/**
 * The three model calls of a run (KO-405): the list of groups, the features of one group, the questions asked first.
 * Each one frames its data as untrusted (ADR 0011), asks for one JSON object and checks its shape: what comes back is
 * a proposal the person reviews, never an instruction.
 */
export interface AgentCall {
  readonly prompt: ReturnType<typeof framePrompt>;
  readonly output: LlmOutputSpec;
  readonly budget: LlmBudget;
  readonly trace: LlmTrace;
}

export const PURPOSES = {
  groups: "koklo-functional-groups",
  features: "koklo-functional-features",
  questions: "koklo-functional-questions",
} as const;

const COMMON = { maxPromptChars: 60_000, maxCostMicroUsd: 500_000 } as const;
const BUDGETS = {
  groups: { maxOutputTokens: 2000, timeoutMs: 60_000, ...COMMON },
  features: { maxOutputTokens: 8000, timeoutMs: 120_000, ...COMMON },
  questions: { maxOutputTokens: 800, timeoutMs: 60_000, ...COMMON },
} as const satisfies Record<string, LlmBudget>;

/** What the calls are made from; the texts are all data. */
export interface CallContext {
  readonly mode: RunMode;
  /** The project's content language, as a BCP 47 tag. */
  readonly contentLocale: string;
  /** The published idea, one text per page, the need first. */
  readonly idea: readonly { readonly page: string; readonly text: string }[];
  readonly instruction: string;
  /** Questions Koklo asked and what the person answered. */
  readonly answers: readonly { readonly question: string; readonly answer: string }[];
  /** What the spec already holds: group titles with their feature titles (a further run). */
  readonly existing: readonly string[];
  readonly leftOutBefore: readonly string[];
  readonly correlationId: string;
}

/** The idea may not take the whole prompt budget. */
const MAX_IDEA_CHARS = 40_000;

const languageOf = (locale: string): Trusted => {
  const base = locale.split("-")[0];
  return base === "fr" ? writeIn.fr : base === "en" ? writeIn.en : writeIn.other;
};

const depthOf = (mode: RunMode): readonly Trusted[] =>
  mode === "complete"
    ? [completeInstructions]
    : mode === "further"
      ? [essentialInstructions, furtherInstructions]
      : [essentialInstructions];

function dataOf(context: CallContext, extra: readonly string[] = []): Untrusted[] {
  const share = Math.floor(MAX_IDEA_CHARS / Math.max(1, context.idea.length));
  const answered = context.answers.filter((item) => item.answer.trim() !== "");
  return [
    ...context.idea.map(
      ({ page, text }) =>
        new Untrusted("spec-file", `Published idea, page ${page}:\n${text.slice(0, share)}`),
    ),
    ...(context.instruction
      ? [new Untrusted("user-input", `The person's guidance:\n${context.instruction}`)]
      : []),
    ...(answered.length > 0
      ? [
          new Untrusted(
            "user-input",
            `Answers to your questions:\n${answered
              .map((item) => `${item.question}\n${item.answer}`)
              .join("\n")}`,
          ),
        ]
      : []),
    ...(context.existing.length > 0
      ? [
          new Untrusted(
            "spec-file",
            `Already in the Functional spec:\n${context.existing.join("\n")}`.slice(0, 8000),
          ),
        ]
      : []),
    ...(context.leftOutBefore.length > 0
      ? [
          new Untrusted(
            "model-output",
            `Left aside last time:\n${context.leftOutBefore.join("\n")}`.slice(0, 4000),
          ),
        ]
      : []),
    ...extra.map((text) => new Untrusted("model-output", text)),
  ];
}

const newNonce = (): string =>
  Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

const object = (properties: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const text = { type: "string" };
const list = (items: unknown) => ({ type: "array", items });
const leftOut = list(object({ title: text, reason: text }));

const SCHEMAS = {
  groups: object({ groups: list(object({ title: text, description: text })), leftOut }),
  features: object({
    features: list(
      object({ title: text, summary: text, criteria: list(text), page: text, reason: text }),
    ),
    leftOut,
  }),
  questions: object({ questions: list(text) }),
} as const;

function callOf(
  step: keyof typeof PURPOSES,
  instructions: readonly Trusted[],
  data: Untrusted[],
  context: CallContext,
): AgentCall {
  return {
    prompt: framePrompt({
      instructions: joinTrusted(
        commonInstructions,
        languageOf(context.contentLocale),
        ...instructions,
      ),
      data,
      nonce: newNonce(),
    }),
    output: { kind: "json", schema: SCHEMAS[step] },
    budget: BUDGETS[step],
    trace: { purpose: PURPOSES[step], correlationId: context.correlationId },
  };
}

export const groupsCall = (context: CallContext): AgentCall =>
  callOf("groups", [...depthOf(context.mode), groupsInstructions], dataOf(context), context);

export const featuresCall = (
  context: CallContext,
  group: { readonly title: string; readonly description: string },
  groups: readonly { readonly title: string }[],
): AgentCall =>
  callOf(
    "features",
    [...depthOf(context.mode), featuresInstructions],
    dataOf(context, [
      `All the groups of the list: ${groups.map((item) => item.title).join(", ")}`,
      `Group to write now: ${group.title}\n${group.description}`,
    ]),
    context,
  );

export const questionsCall = (context: CallContext): AgentCall =>
  callOf("questions", [questionsInstructions], dataOf(context), context);

export class InvalidRunOutputError extends Error {
  override readonly name = "InvalidRunOutputError";
}

const invalid = (): never => {
  throw new InvalidRunOutputError("The model's answer does not have the expected shape.");
};
const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : invalid();
const array = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : invalid());
/** One line: line breaks and control characters become spaces, and the field stays within the spec's limit. */
const line = (value: unknown, max: number): string =>
  typeof value === "string"
    ? value
        .replace(/[\p{Cc}\u2028\u2029]+/gu, " ")
        .trim()
        .slice(0, max)
    : invalid();

/** Cut at the last word that fits, with an ellipsis, rather than in the middle of a word. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export interface LeftOut {
  readonly title: string;
  readonly reason: string;
}

const leftOutOf = (value: unknown): LeftOut[] =>
  array(value)
    .map((entry) => {
      const item = record(entry);
      return { title: line(item.title, 200), reason: line(item.reason, 500) };
    })
    .filter((item) => item.title !== "");

const checked = <T>(raw: Unvalidated<unknown>, parse: (value: unknown) => T): T =>
  validateLlmOutput(raw, parse).value;

export const parseGroups = (raw: Unvalidated<unknown>) =>
  checked(raw, (value) => {
    const out = record(value);
    return {
      groups: array(out.groups)
        .map((entry) => {
          const item = record(entry);
          return { title: line(item.title, 120), description: line(item.description, 500) };
        })
        .filter((item) => item.title !== ""),
      leftOut: leftOutOf(out.leftOut),
    };
  });

export const parseFeatures = (raw: Unvalidated<unknown>) =>
  checked(raw, (value) => {
    const out = record(value);
    return {
      features: array(out.features)
        .map((entry) => {
          const item = record(entry);
          return {
            title: line(item.title, 200),
            summary: line(item.summary, 500),
            criteria: array(item.criteria)
              .map((criterion) => line(criterion, 1000))
              .filter(Boolean)
              .slice(0, 100),
            page: line(item.page, 40),
            // Why Koklo proposes it (KO-503). An answer without it still counts: the feature then shows no reason.
            reason: item.reason === undefined ? "" : clip(line(item.reason, WHY_MAX * 2), WHY_MAX),
          };
        })
        .filter((item) => item.title !== ""),
      leftOut: leftOutOf(out.leftOut),
    };
  });

export const parseQuestions = (raw: Unvalidated<unknown>): string[] =>
  checked(raw, (value) =>
    array(record(value).questions)
      .map((entry) => line(entry, 300))
      .filter(Boolean)
      .slice(0, QUESTIONS_MAX),
  );
