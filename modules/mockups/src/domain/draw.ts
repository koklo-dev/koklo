/**
 * Koklo draws a screen (KO-805), pure: what `mockups.draw` hands Koklo as data (the screen's sheet, the charte, the
 * features and their criteria, the supports, the neighbouring screens' mockups), the JSON schema of its answer, how the
 * answer is read, and which findings of Koklo's check (KO-803) it gets back for its one retry. The operation reads the
 * Design and the Functional spec, asks Koklo and saves; these functions decide. Everything here is data for the model,
 * never an instruction: the instructions are `agent/instructions.ts`, a `Trusted` template.
 */
import type { CheckLine, MockupCheck } from "./check.ts";
import { SUPPORT_IDS, type SupportId } from "./screens.ts";

/** The screen's sheet as `design.brief` gives it (the fields Koklo reads). */
export interface DrawSheet {
  readonly id: string;
  readonly title: string;
  readonly purpose: string;
  readonly journey: string | null;
  readonly texts: readonly string[];
  readonly states: readonly string[];
  readonly data: readonly string[];
  readonly components: readonly { readonly name: string; readonly role: string | null }[];
  readonly notes: readonly { readonly support: SupportId; readonly text: string }[];
}

/** The charte as `design.system` gives it (the fields Koklo reads). */
export interface DrawCharte {
  readonly colors: readonly {
    readonly name: string;
    readonly value: string;
    readonly usage: string;
  }[];
  readonly titles: DrawTypeface;
  readonly text: DrawTypeface;
}

export interface DrawTypeface {
  readonly font: string;
  readonly fallback: string;
  readonly weight?: number | undefined;
  readonly sizes?: Readonly<Partial<Record<SupportId, number>>> | undefined;
  readonly lineHeight?: number | undefined;
}

/** A feature the screen serves, with its criteria in order (null where the Functional spec could not be read). */
export interface DrawFeature {
  readonly id: string;
  readonly title: string | null;
  readonly criteria: readonly string[] | null;
}

/** A neighbouring screen of the journey, with the HTML of its mockup on the main support when it is drawn. */
export interface DrawNeighbour {
  readonly id: string;
  readonly title: string;
  readonly place: "before" | "after";
  readonly support: SupportId | null;
  readonly html: string | null;
}

export interface DrawBrief {
  readonly sheet: DrawSheet;
  readonly charte: DrawCharte | null;
  readonly features: readonly DrawFeature[];
  /** The supports kept, the main one first, with their width in CSS px. */
  readonly supports: readonly { readonly id: SupportId; readonly width: number }[];
  readonly neighbours: readonly DrawNeighbour[];
}

/** How much of a neighbour's document Koklo reads: its header and first components, not its whole page. */
export const NEIGHBOUR_MAX_CHARS = 24_000;

/** The neighbours Koklo reads: the screen before and the screen after in the journey. */
export const MAX_NEIGHBOURS = 2;

const list = (items: readonly string[]) => items.map((item) => `- ${item}`);

const typeface = (role: string, face: DrawTypeface) => {
  const sizes = SUPPORT_IDS.flatMap((id) =>
    face.sizes?.[id] !== undefined ? [`${face.sizes[id]} px on ${id}`] : [],
  );
  return `- ${role}: "${face.font}", fallback ${face.fallback}${
    face.weight !== undefined ? `, weight ${face.weight}` : ""
  }${sizes.length > 0 ? `, ${sizes.join(", ")}` : ""}${
    face.lineHeight !== undefined ? `, line height ${face.lineHeight}` : ""
  }`;
};

/**
 * The texts Koklo reads, one source each (the sheet, the charte, the features, the supports, each neighbour drawn), in
 * English headings with the project's own words inside: data, never an instruction.
 */
export function drawSources(brief: DrawBrief): string[] {
  const { sheet } = brief;
  const sheetText = [
    `# Screen ${sheet.id} · ${sheet.title}`,
    `Purpose: ${sheet.purpose || "(none written)"}`,
    `Journey: ${sheet.journey ?? "(none)"}`,
    "",
    "## Exact texts, in reading order",
    ...(sheet.texts.length > 0 ? list(sheet.texts) : ["(the sheet lists none)"]),
    "",
    "## States to code",
    ...(sheet.states.length > 0 ? list(sheet.states) : ["(the sheet lists none)"]),
    "",
    "## Data shown",
    ...(sheet.data.length > 0 ? list(sheet.data) : ["(the sheet lists none)"]),
    ...(sheet.components.length > 0
      ? [
          "",
          "## Components of the design system it uses",
          ...list(
            sheet.components.map((item) => (item.role ? `${item.name}: ${item.role}` : item.name)),
          ),
        ]
      : []),
    ...(sheet.notes.length > 0
      ? [
          "",
          "## What differs on each support",
          ...list(sheet.notes.map((note) => `${note.support}: ${note.text}`)),
        ]
      : []),
  ].join("\n");
  const charteText = brief.charte
    ? [
        "# The charte",
        "## Colours",
        ...list(
          brief.charte.colors.map(
            (color) => `${color.name}: ${color.value}${color.usage ? ` (${color.usage})` : ""}`,
          ),
        ),
        "## Fonts",
        typeface("Titles", brief.charte.titles),
        typeface("Text", brief.charte.text),
      ].join("\n")
    : "# The charte\n(the Design has no charte yet: use greys and a system font)";
  const featuresText = [
    "# Features and their acceptance criteria",
    ...(brief.features.length > 0
      ? brief.features.flatMap((feature) => [
          `## ${feature.id}${feature.title ? ` · ${feature.title}` : ""}`,
          ...(feature.criteria === null
            ? ["(its criteria could not be read)"]
            : feature.criteria.length === 0
              ? ["(no criterion)"]
              : feature.criteria.map((text, index) => `- ${feature.id}.${index + 1}: ${text}`)),
        ])
      : ["(the screen serves no feature)"]),
  ].join("\n");
  const supportsText = [
    "# Supports to draw, the main one first",
    ...list(
      (brief.supports.length > 0
        ? brief.supports
        : [
            { id: "phone" as const, width: 390 },
            { id: "desktop" as const, width: 1440 },
          ]
      ).map(
        (support, index) =>
          `${support.id}: ${support.width} px wide${index === 0 ? " (main)" : ""}`,
      ),
    ),
  ].join("\n");
  const neighbours = brief.neighbours
    .slice(0, MAX_NEIGHBOURS)
    .flatMap((neighbour) =>
      neighbour.html
        ? [
            [
              `# Neighbouring screen ${neighbour.id} · ${neighbour.title} (${
                neighbour.place === "before" ? "the screen before" : "the screen after"
              }), its mockup on ${neighbour.support}`,
              neighbour.html.length > NEIGHBOUR_MAX_CHARS
                ? `${neighbour.html.slice(0, NEIGHBOUR_MAX_CHARS)}\n(cut here)`
                : neighbour.html,
            ].join("\n"),
          ]
        : [
            `# Neighbouring screen ${neighbour.id} · ${neighbour.title} (${
              neighbour.place === "before" ? "the screen before" : "the screen after"
            }): not drawn yet`,
          ],
    );
  return [sheetText, charteText, featuresText, supportsText, ...neighbours];
}

/** The JSON schema of Koklo's answer: one document per support kept, all required, and a sentence. */
export function drawSchemaOf(supports: readonly SupportId[]): Record<string, unknown> {
  const ids = supports.length > 0 ? supports : (["phone", "desktop"] as const);
  return {
    type: "object",
    additionalProperties: false,
    required: ["documents", "summary"],
    properties: {
      documents: {
        type: "object",
        additionalProperties: false,
        required: [...ids],
        properties: Object.fromEntries(
          ids.map((id) => [
            id,
            { type: "string", description: `The complete HTML document on ${id}.` },
          ]),
        ),
      },
      summary: { type: "string" },
    },
  };
}

export interface Drawing {
  readonly documents: Partial<Record<SupportId, string>>;
  readonly summary: string;
}

/**
 * Koklo's answer read loosely: the document of each support kept (a support it was not asked for is dropped), or null
 * when one is missing or is not a page.
 */
export function drawingOf(output: unknown, supports: readonly SupportId[]): Drawing | null {
  if (typeof output !== "object" || output === null) return null;
  const { documents, summary } = output as { documents?: unknown; summary?: unknown };
  if (typeof documents !== "object" || documents === null) return null;
  const ids = supports.length > 0 ? supports : (["phone", "desktop"] as const);
  const found: Partial<Record<SupportId, string>> = {};
  for (const id of ids) {
    const html = (documents as Record<string, unknown>)[id];
    if (typeof html !== "string" || !/<(?:html|body)[\s>]/i.test(html)) return null;
    found[id] = html;
  }
  return {
    documents: found,
    summary: typeof summary === "string" ? summary.trim().slice(0, 300) : "",
  };
}

/**
 * The warnings of Koklo's check Koklo can fix by drawing again: a colour or font outside the charte, a criterion, a
 * text or a state missing. "No charte" and "criteria could not be read" are not the drawing's fault.
 */
export function fixableFindings(check: MockupCheck): CheckLine[] {
  return check.lines.filter(
    (line) =>
      line.status === "warning" &&
      line.id !== "nocharte" &&
      !(line.id.startsWith("criteria:") && line.count === undefined),
  );
}

/**
 * The first drawing and the findings of its check, as Koklo reads them for its one retry (the draft's `replaces`):
 * data, in English, the check's own details.
 */
export function retryData(drawing: Drawing, findings: readonly CheckLine[]): string {
  return [
    "# Koklo's check of the earlier drawing: fix every finding",
    ...findings.map((line) => `- ${line.detail ?? line.id}`),
    "",
    "# The earlier drawing",
    ...SUPPORT_IDS.flatMap((id) => {
      const html = drawing.documents[id];
      return html === undefined ? [] : [`## ${id}`, html];
    }),
  ].join("\n");
}
