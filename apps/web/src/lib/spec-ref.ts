import { specPath } from "./shell-routes.ts";

/**
 * Identifiants de la spec cités dans les textes et les pastilles (TK-115k) : chacun a un écran, un onglet et le
 * paramètre d'adresse qui l'ouvre. Les motifs sont ceux des écrans ; l'adresse ne vient jamais du texte lui-même.
 */
const TARGETS: ReadonlyArray<[source: string, path: (projectId: string, id: string) => string]> = [
  ["F-\\d{3,}", (p, id) => `${specPath(p, "functional")}?tab=features&sel=${id}`],
  ["R-\\d{3,}", (p, id) => `${specPath(p, "functional")}?tab=rules&sel=${id}`],
  ["RL-[a-z0-9]+(?:-[a-z0-9]+)*", (p, id) => `${specPath(p, "functional")}?tab=roles&sel=${id}`],
  ["P-[a-z0-9]+(?:-[a-z0-9]+)*", (p, id) => `${specPath(p, "functional")}?tab=flows&sel=${id}`],
  ["T-[a-z0-9]+(?:-[a-z0-9]+)*", (p, id) => `${specPath(p, "data")}?tab=tables&sel=${id}`],
  [
    "C-[a-z0-9]+(?:-[a-z0-9]+)*",
    (p, id) => `${specPath(p, "architecture")}?tab=components&c=${id}`,
  ],
  ["ADR-\\d{3,}", (p, id) => `${specPath(p, "architecture")}?tab=decisions&d=${id}`],
  ["ST-[a-z0-9]+(?:-[a-z0-9]+)*", (p, id) => `${specPath(p, "technical")}?tab=stack&sel=${id}`],
  ["NFR-[a-z0-9]+(?:-[a-z0-9]+)*", (p, id) => `${specPath(p, "technical")}?tab=nfr&nfr=${id}`],
  ["SEC-T\\d{2,}", (p, id) => `${specPath(p, "security")}?tab=threats&threat=${id}`],
];

/** Aspect d'un identifiant cité devenu lien. */
export const REF_LINK_CLASS =
  "rounded-sm text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const EXACT = TARGETS.map(([source, path]) => [new RegExp(`^(?:${source})$`), path] as const);
const OPERATION = /^[a-z0-9][A-Za-z0-9_-]*\.[a-z0-9][A-Za-z0-9_-]*$/;
/** Dans un texte : jamais collé à un mot ni pris dans un chemin de fichier. */
const CITED = new RegExp(
  `(?<![\\p{L}\\p{N}_/.-])(?:${TARGETS.map(([source]) => source).join("|")})(?![\\p{L}\\p{N}_-])`,
  "gu",
);

/** Adresse de l'élément, `null` sans écran ; un point d'accès (`zone.verbe`) se reconnaît à son type seul. */
export function refHrefOf(projectId: string, id: string, kind?: string): string | null {
  if (kind === "endpoint") {
    return OPERATION.test(id) ? `${specPath(projectId, "technical")}?tab=api&op=${id}` : null;
  }
  const found = EXACT.find(([pattern]) => pattern.test(id));
  return found ? found[1](projectId, id) : null;
}

export interface TextPart {
  text: string;
  /** Le morceau est un identifiant cité. */
  ref: boolean;
  /** Position dans le texte : clé stable. */
  at: number;
}

export function splitRefs(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const match of text.matchAll(CITED)) {
    if (match.index > from)
      parts.push({ text: text.slice(from, match.index), ref: false, at: from });
    parts.push({ text: match[0], ref: true, at: match.index });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), ref: false, at: from });
  return parts;
}
