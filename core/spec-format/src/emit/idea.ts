import { Document, stringify, visit } from "yaml";

/** Status of an idea page as the database carries it (mirror of the `IdeaPageStatus` enum). */
export type IdeaPageFileStatus = "empty" | "draft" | "review" | "stable";
export type IdeaPageFileOrigin = "template" | "user" | "agent";

/** An idea page to write to `idea/<slug>.md` (handover 02 §4). */
export interface IdeaPageFile {
  readonly slug: string;
  readonly title: string;
  readonly status: IdeaPageFileStatus;
  readonly required: boolean;
  readonly origin: IdeaPageFileOrigin;
  /** ISO 8601 instant; only the date is written (`mis_a_jour: 2026-11-05`). */
  readonly updatedAt: string;
  /** Display names of the contributors, never an email. */
  readonly contributors: readonly string[];
  readonly contentMd: string;
  /** Set aside by the team (`ecartee: true`); written only when true, so older files read back unchanged. */
  readonly dismissed?: boolean;
}

export interface IdeaIndexPage {
  readonly slug: string;
  readonly title: string;
  readonly position: number;
  readonly required: boolean;
  readonly origin: IdeaPageFileOrigin;
}

/** Content of `idea/_index.yaml`: the order of pages is carried by `position`. */
export interface IdeaIndex {
  readonly structure: string;
  readonly pages: readonly IdeaIndexPage[];
}

/** Typed error: `path` is the JSON pointer of the refused value. */
export class EmitIdeaError extends Error {
  readonly path: string;

  constructor(message: string, path: string) {
    super(`${message} (${path === "" ? "racine" : path})`);
    this.name = "EmitIdeaError";
    this.path = path;
  }
}

const STATUS_LABEL: Record<IdeaPageFileStatus, string> = {
  empty: "vide",
  draft: "brouillon",
  review: "a-relire",
  stable: "stable",
};
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T|$)/;
const FORBIDDEN_IN_LINE = /[\p{Cc}\u2028\u2029]/u;

/** One line, without a control character or a Unicode line separator: otherwise the text would leave its line. */
function assertLine(value: string, path: string): void {
  if (FORBIDDEN_IN_LINE.test(value)) {
    throw new EmitIdeaError("saut de ligne ou caractère de contrôle interdit", path);
  }
}

function assertPage(page: IdeaPageFile): void {
  assertLine(page.slug, "/slug");
  assertLine(page.title, "/title");
  if (!ISO_DATE.test(page.updatedAt)) throw new EmitIdeaError("date invalide", "/updatedAt");
  page.contributors.forEach((name, i) => {
    assertLine(name, `/contributors/${i}`);
  });
  if (page.contentMd.includes("\0"))
    throw new EmitIdeaError("caractère NUL interdit", "/contentMd");
}

/** File `idea/<slug>.md`: YAML header, h1 title, then the Markdown content as is. */
export function emitIdeaPage(page: IdeaPageFile): string {
  assertPage(page);
  const header = stringify(
    {
      id: page.slug,
      titre: page.title,
      statut: STATUS_LABEL[page.status],
      requise: page.required,
      origine: page.origin,
      mis_a_jour: page.updatedAt.slice(0, 10),
      contributeurs: [...page.contributors],
      ...(page.dismissed ? { ecartee: true } : {}),
    },
    { lineWidth: 0, flowCollectionPadding: false },
  );
  const body = page.contentMd.trim() === "" ? "" : `\n${page.contentMd}`;
  return `---\n${header}---\n# ${page.title}\n${body}`;
}

function assertIndex(index: IdeaIndex): void {
  assertLine(index.structure, "/structure");
  const seen = new Set<string>();
  index.pages.forEach((page, i) => {
    assertLine(page.slug, `/pages/${i}/slug`);
    assertLine(page.title, `/pages/${i}/title`);
    if (seen.has(page.slug)) throw new EmitIdeaError("slug en double", `/pages/${i}/slug`);
    seen.add(page.slug);
  });
}

/** File `idea/_index.yaml`: pages sorted by position, `requise` if true, `origine` outside the template. */
export function emitIdeaIndex(index: IdeaIndex): string {
  assertIndex(index);
  const pages = [...index.pages]
    .sort((a, b) => a.position - b.position)
    .map((page) => ({
      slug: page.slug,
      titre: page.title,
      ...(page.required ? { requise: true } : {}),
      ...(page.origin === "template" ? {} : { origine: page.origin }),
    }));
  const doc = new Document({ structure: index.structure, pages });
  doc.commentBefore = " idea/_index.yaml";
  visit(doc, {
    Map(key, node) {
      if (key !== null) node.flow = true;
    },
  });
  return doc.toString({ lineWidth: 0, flowCollectionPadding: true });
}

/** Summary of the idea to write to `idea/_synthese.md` (TK-91): generated text, never a page of the folder. */
export interface IdeaSynthesisFile {
  /** Label of the version that carries it (`idea-vN`). */
  readonly source: string;
  /** ISO 8601 instant; only the date is written. */
  readonly updatedAt: string;
  readonly contentMd: string;
}

const SYNTHESIS_SOURCE = /^idea-v[1-9][0-9]{0,3}$/;
const SYNTHESIS_TITLE = "Synthèse";

/** File `idea/_synthese.md`: header flagged `genere: true`, h1 title, then the generated content. */
export function emitIdeaSynthesis(synthesis: IdeaSynthesisFile): string {
  if (!SYNTHESIS_SOURCE.test(synthesis.source)) {
    throw new EmitIdeaError("étiquette de version invalide", "/source");
  }
  if (!ISO_DATE.test(synthesis.updatedAt)) throw new EmitIdeaError("date invalide", "/updatedAt");
  if (synthesis.contentMd.includes("\0")) {
    throw new EmitIdeaError("caractère NUL interdit", "/contentMd");
  }
  const header = stringify(
    {
      id: "_synthese",
      titre: SYNTHESIS_TITLE,
      genere: true,
      source: synthesis.source,
      mis_a_jour: synthesis.updatedAt.slice(0, 10),
    },
    { lineWidth: 0, flowCollectionPadding: false },
  );
  const body = synthesis.contentMd.trim() === "" ? "" : `\n${synthesis.contentMd}`;
  return `---\n${header}---\n# ${SYNTHESIS_TITLE}\n${body}`;
}
