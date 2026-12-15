import { parse } from "yaml";
import { EmitError } from "./emit/errors.ts";
import { isOneLine } from "./emit/yaml-inline.ts";
import { splitFrontMatter } from "./parse/frontmatter.ts";

/**
 * Sections of a document as `NN-<slug>.md` files: architecture (`architecture/overview/`, TK-111, B508), technical
 * specification (`tech/cahier-technique/`, TK-115, B723) and security file (`security/dossier/`, TK-117). Never
 * indexed in the database, read in Git. The status lives in the front matter (`statut: brouillon | a_relire | validee`); an empty body is "À rédiger", whatever the declared status.
 * Pure functions, without I/O; reading never throws.
 */
export const DOC_SECTION_DELIVERABLES = ["architecture", "technical", "security"] as const;
export type DocSectionDeliverable = (typeof DOC_SECTION_DELIVERABLES)[number];
export const DOC_SECTION_DIRS: Readonly<Record<DocSectionDeliverable, string>> = {
  architecture: "architecture/overview",
  technical: "tech/cahier-technique",
  security: "security/dossier",
};
export const DOC_SECTION_DIR = DOC_SECTION_DIRS.architecture;
export const DOC_SECTION_STATUSES = ["brouillon", "a_relire", "validee", "a_rediger"] as const;
export type DocSectionStatus = (typeof DOC_SECTION_STATUSES)[number];

export interface DocSection {
  title: string;
  status: DocSectionStatus;
  markdown: string;
}

/** Expected sections of the security file, in order; `proposed`: proposed, never required. */
export const SECURITY_DOSSIER_SECTIONS: readonly {
  readonly slug: string;
  readonly title: string;
  readonly proposed?: boolean;
}[] = [
  { slug: "objet", title: "Objet et périmètre" },
  { slug: "donnees", title: "Données personnelles et RGPD" },
  { slug: "auth", title: "Authentification et sessions" },
  { slug: "acces", title: "Contrôle d'accès" },
  { slug: "menaces", title: "Menaces et parades" },
  { slug: "secrets", title: "Secrets et dépendances" },
  { slug: "incident", title: "Réponse à un incident" },
  { slug: "sauvegardes", title: "Sauvegardes et restauration", proposed: true },
];

const FILE_NAME = /^(\d{2,})-([a-z0-9][a-z0-9-]*)\.md$/;
const STORED = ["brouillon", "a_relire", "validee"] as const;

export class EmitDocSectionError extends EmitError {
  constructor(message: string, path: string) {
    super("EmitDocSectionError", message, path);
  }
}

export const docSectionPath = (
  num: number,
  slug: string,
  deliverable: DocSectionDeliverable = "architecture",
): string => `${DOC_SECTION_DIRS[deliverable]}/${String(num).padStart(2, "0")}-${slug}.md`;

/** Order number and slug of a section path of the deliverable, `undefined` for any other path. */
export function docSectionSlugOf(
  path: string,
  deliverable: DocSectionDeliverable = "architecture",
): { num: number; slug: string } | undefined {
  const dir = `${DOC_SECTION_DIRS[deliverable]}/`;
  const match = path.startsWith(dir) ? FILE_NAME.exec(path.slice(dir.length)) : null;
  return match === null ? undefined : { num: Number(match[1]), slug: match[2] as string };
}

function storedStatus(front: string): (typeof STORED)[number] {
  try {
    const value = (parse(front) as { statut?: unknown } | null)?.statut;
    return STORED.find((status) => status === value) ?? "brouillon";
  } catch {
    return "brouillon";
  }
}

/** Section read: title of the first `# `, status, body without the title (trimmed). Never throws. */
export function parseDocSection(content: string): DocSection {
  const parts = splitFrontMatter(content);
  const lines = parts === undefined ? content.split(/\r?\n/) : parts.body;
  const heading = lines.findIndex((line) => /^# /.test(line));
  const title = heading < 0 ? "" : (lines[heading] as string).slice(2).trim();
  const body = (heading < 0 ? lines : lines.slice(heading + 1)).join("\n").trim();
  const status = body === "" ? "a_rediger" : storedStatus(parts?.front ?? "");
  return { title, status, markdown: body };
}

/** Section -> file: fixed front matter, title, body. `parseDocSection(emit(s))` returns `s`; emission is idempotent. */
export function emitDocSection(section: DocSection): string {
  const title = section.title;
  if (title === "" || !isOneLine(title)) {
    throw new EmitDocSectionError("le titre tient sur une ligne non vide", "/title");
  }
  const status = section.status === "a_rediger" ? "brouillon" : section.status;
  const body = section.markdown.trim();
  const lines = [
    "---",
    `statut: ${status}`,
    "---",
    `# ${title}`,
    ...(body === "" ? [] : ["", body]),
  ];
  return `${lines.join("\n")}\n`;
}
