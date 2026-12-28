import { parse } from "yaml";

/**
 * `planned_for` (format `spec_version: 3`, ADR 0003): the version an element file is planned for, written as a last
 * key of the YAML front matter (Markdown) or of the document (YAML). `v0.2.0`, or an empty value for "Later". A file
 * without the key is planned for the project's first version.
 */

/** A version number without the `v` (`0.2.0`), or null for "Later". */
export type PlannedFor = string | null;

export interface SplitPlannedFor {
  /** The file as it was before `planned_for` was added: what the kind's parser reads. */
  readonly content: string;
  /** Undefined: the file carries no `planned_for`. */
  readonly plannedFor: PlannedFor | undefined;
  /** The key is there but says something that is no version. */
  readonly invalid: boolean;
}

const NUMBER = /^v?((?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2})$/;
const LINE = /^planned_for:(?:[ \t].*)?\r?$/;
const FENCE = /^---[ \t]*\r?$/;

/** The lines where the key may be: the front matter of a Markdown file, else the whole YAML document. */
function scope(lines: readonly string[]): { from: number; to: number } {
  if (!FENCE.test(lines[0]?.replace(/^\uFEFF/, "") ?? "")) return { from: 0, to: lines.length };
  const end = lines.findIndex((line, i) => i > 0 && FENCE.test(line));
  return end < 0 ? { from: 0, to: 0 } : { from: 1, to: end };
}

function readPlanned(line: string): { plannedFor?: PlannedFor; invalid: boolean } {
  let value: unknown;
  try {
    value = (parse(line.trimEnd()) as { planned_for?: unknown }).planned_for;
  } catch {
    return { invalid: true };
  }
  if (value === null || value === "later") return { plannedFor: null, invalid: false };
  const match = typeof value === "string" ? NUMBER.exec(value) : null;
  return match?.[1] ? { plannedFor: match[1], invalid: false } : { invalid: true };
}

export function splitPlannedFor(content: string): SplitPlannedFor {
  const lines = content.split("\n");
  const { from, to } = scope(lines);
  const at = lines.findIndex((line, i) => i >= from && i < to && LINE.test(line));
  if (at < 0) return { content, plannedFor: undefined, invalid: false };
  const { plannedFor, invalid } = readPlanned(lines[at] ?? "");
  return {
    content: [...lines.slice(0, at), ...lines.slice(at + 1)].join("\n"),
    plannedFor,
    invalid,
  };
}

/** The file with its `planned_for` line. The content must not already carry one. */
export function withPlannedFor(content: string, plannedFor: PlannedFor): string {
  const line = plannedFor === null ? "planned_for:" : `planned_for: v${plannedFor}`;
  const lines = content.split("\n");
  if (FENCE.test(lines[0] ?? "")) {
    const { to } = scope(lines);
    return [...lines.slice(0, to), line, ...lines.slice(to)].join("\n");
  }
  return `${content.endsWith("\n") ? content : `${content}\n`}${line}\n`;
}
