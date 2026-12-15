import { stringify } from "yaml";
import { type Criterion, type Feature, FeatureSchema } from "../entities/index.ts";
import { CRITERIA_TITLE, DESCRIPTION_TITLE, STEP_LABEL_BY_TYPE } from "../markdown-vocabulary.ts";
import { toPointer } from "../parse/zod-issues.ts";

/** Typed error: `path` is the JSON pointer of the refused value. */
export class EmitFeatureError extends Error {
  readonly path: string;

  constructor(message: string, path: string) {
    super(`${message} (${path === "" ? "racine" : path})`);
    this.name = "EmitFeatureError";
    this.path = path;
  }
}

const LINK_KEYS = ["tables", "endpoints", "ecrans", "roles", "regles", "nfr"] as const;

/** A single line, without a line-break control character: otherwise the text would leave its line. */
function assertSingleLine(value: string, path: string): void {
  if (value.includes("\r") || value.includes("\n") || value.includes("\0")) {
    throw new EmitFeatureError("saut de ligne ou caractère NUL interdit", path);
  }
}

/** Markdown line read back identically: no edge space (the parser strips them). */
function assertTrimmedLine(value: string, path: string): void {
  assertSingleLine(value, path);
  if (value !== value.trim()) {
    throw new EmitFeatureError("espace en début ou en fin de texte interdit", path);
  }
}

function assertDescription(description: string): void {
  if (description.includes("\r") || description.includes("\0")) {
    throw new EmitFeatureError("retour chariot ou caractère NUL interdit", "/description");
  }
  for (const line of description.split("\n")) {
    if (/^##\s/.test(line) || /^##$/.test(line) || line.trimEnd() === "---") {
      throw new EmitFeatureError(
        "ligne structurelle (`## ...` ou `---`) interdite dans la description",
        "/description",
      );
    }
  }
}

function assertCriteria(criteres: readonly Criterion[]): void {
  const seen = new Set<string>();
  for (const [i, criterion] of criteres.entries()) {
    if (seen.has(criterion.id)) {
      throw new EmitFeatureError("identifiant de critère dupliqué", `/criteres/${i}/id`);
    }
    seen.add(criterion.id);
    assertTrimmedLine(criterion.titre, `/criteres/${i}/titre`);
    for (const [j, step] of criterion.etapes.entries()) {
      assertTrimmedLine(step.texte, `/criteres/${i}/etapes/${j}/texte`);
    }
  }
}

/** Safe YAML scalar (quotes added if needed), on one line, without an anchor or a tag. */
function yamlScalar(value: string): string {
  const text = stringify(value, { lineWidth: 0 }).trimEnd();
  // Literal block (`|-`) for a document marker such as `---`: quote it as JSON (valid YAML).
  return text.includes("\n") ? JSON.stringify(value) : text;
}

function criterionLines(criterion: Criterion): string[] {
  return [
    "",
    `### ${criterion.id} — ${criterion.titre}`,
    ...criterion.etapes.map((step) => `- **${STEP_LABEL_BY_TYPE[step.type]}** ${step.texte}`),
  ];
}

/**
 * Feature -> canonical Markdown (appendix A §4.2): front matter with a FIXED key order, lists of
 * links in flow style, `## Description`, then the criteria `### AC-n — title` and their steps.
 * Pure function; only throws `EmitFeatureError`. The order of lists and criteria is kept.
 * `parseFeatureMarkdown(emit(f))` returns `f`, and emission is idempotent.
 */
export function emitFeatureMarkdown(feature: Feature): string {
  const checked = FeatureSchema.safeParse(feature);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    throw new EmitFeatureError(issue?.message ?? "feature invalide", toPointer(issue?.path ?? []));
  }
  const value = checked.data;
  assertSingleLine(value.titre, "/titre");
  if (value.zone !== undefined) assertSingleLine(value.zone, "/zone");
  const description = value.description.trim();
  assertDescription(description);
  assertCriteria(value.criteres);
  const lines = [
    "---",
    `id: ${value.id}`,
    `titre: ${yamlScalar(value.titre)}`,
    `statut: ${value.statut}`,
    `priorite: ${value.priorite}`,
    ...(value.zone === undefined ? [] : [`zone: ${yamlScalar(value.zone)}`]),
    ...LINK_KEYS.map((key) => `${key}: [${value[key].join(", ")}]`),
    "---",
    "",
    `## ${DESCRIPTION_TITLE}`,
    ...(description === "" ? [] : [description]),
    "",
    `## ${CRITERIA_TITLE}`,
    ...value.criteres.flatMap(criterionLines),
  ];
  return `${lines.join("\n")}\n`;
}
