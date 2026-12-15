import { type BusinessRule, BusinessRuleSchema } from "../entities/index.ts";
import { toPointer } from "../parse/zod-issues.ts";
import { inlineList, isOneLine, yamlScalar } from "./yaml-inline.ts";

/** Typed error: `path` is the JSON pointer of the refused value. */
export class EmitRuleError extends Error {
  readonly path: string;

  constructor(message: string, path: string) {
    super(`${message} (${path === "" ? "racine" : path})`);
    this.name = "EmitRuleError";
    this.path = path;
  }
}

function assertLine(value: string, path: string): void {
  if (!isOneLine(value)) throw new EmitRuleError("une seule ligne, sans espace de bord", path);
}

function assertStatement(text: string): void {
  if (text.includes("\r") || text.includes("\0")) {
    throw new EmitRuleError("retour chariot ou caractère NUL interdit", "/enonce");
  }
  for (const line of text.split("\n")) {
    if (/^##(\s|$)/.test(line) || line.trimEnd() === "---") {
      throw new EmitRuleError("ligne structurelle interdite dans l'énoncé", "/enonce");
    }
  }
}

/**
 * Rule -> canonical Markdown: front matter with a FIXED key order (lists in flow style), `## Énoncé`, then
 * `## Exemples` (one bullet per example). Pure; only throws `EmitRuleError`. `parseRuleMarkdown(emit(r))` returns `r`.
 */
export function emitRuleMarkdown(rule: BusinessRule): string {
  const checked = BusinessRuleSchema.safeParse(rule);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    throw new EmitRuleError(issue?.message ?? "règle invalide", toPointer(issue?.path ?? []));
  }
  const value = checked.data;
  const statement = value.enonce.trim();
  assertStatement(statement);
  if (value.titre !== undefined) assertLine(value.titre, "/titre");
  for (const [i, state] of (value.etats ?? []).entries()) assertLine(state, `/etats/${i}`);
  for (const [i, example] of value.exemples.entries()) assertLine(example, `/exemples/${i}`);
  const lines = [
    "---",
    `id: ${value.id}`,
    ...(value.titre === undefined ? [] : [`titre: ${yamlScalar(value.titre)}`]),
    `type: ${value.type}`,
    `tables: ${inlineList(value.tables)}`,
    `endpoints: ${inlineList(value.endpoints)}`,
    ...(value.etats === undefined ? [] : [`etats: ${inlineList(value.etats)}`]),
    ...(value.fonctionnalites === undefined
      ? []
      : [`fonctionnalites: ${inlineList(value.fonctionnalites)}`]),
    "---",
    "",
    "## Énoncé",
    statement,
    "",
    "## Exemples",
    ...value.exemples.map((example) => `- ${example}`),
  ];
  return `${lines.join("\n")}\n`;
}
