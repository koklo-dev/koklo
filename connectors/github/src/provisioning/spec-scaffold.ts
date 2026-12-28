import type { FileWrite } from "@koklo/domain";

export interface SpecScaffoldInput {
  projectName: string;
  organizationSlug: string;
  projectSlug: string;
  /** The language the skeleton texts are written in (the project's content language, ADR 0007); French when left out. */
  contentLocale?: "fr" | "en";
  /** Framing is previewed: the manifest says format 3, which has versions (ADR 0003). Otherwise format 2. */
  versioned?: boolean;
}

/** Folders of the spec tree (appendix A §4.0) that have no file at first: Git ignores empty folders. */
const EMPTY_DIRECTORIES = [
  "features",
  "architecture/adr",
  "architecture/components",
  "architecture/flows",
  "data/tables",
  "domain/rules",
  "nfr",
  "api/endpoints",
  "tech/stack",
  "security/threats",
  "design/tokens",
  "design/components",
  "design/screens",
  "design/flows",
  "design/fixtures",
  "design/assets",
  "quality/scenarios",
] as const;

/** Quoted YAML string: a slug such as `null` or `123` does not become another type. */
const quoted = (value: string): string => JSON.stringify(value);

/** The skeleton's texts, in each language Koklo writes a spec in (ADR 0007). */
const TEXTS = {
  fr: {
    readme: (name: string) => `# ${name}

Dépôt de spécification géré par Koklo : ne l'éditez pas à la main, les modifications passent par
Koklo (lots d'écriture sur la branche \`cadrage\`).

- \`features/\`, \`data/\`, \`api/\`, \`security/\`, \`design/\`, \`quality/\` : le modèle de spec validé par
  Koklo.
`,
    overview: `# Architecture : contexte

À compléter pendant le cadrage : contexte, composants principaux, dépendances externes.
`,
    tech: `# Cahier technique : objet

À compléter pendant le cadrage : pile retenue, contraintes, environnements.
`,
  },
  en: {
    readme: (name: string) => `# ${name}

Specification repository managed by Koklo: do not edit it by hand, changes go through
Koklo (write batches on the \`cadrage\` branch).

- \`features/\`, \`data/\`, \`api/\`, \`security/\`, \`design/\`, \`quality/\`: the spec model validated by
  Koklo.
`,
    overview: `# Architecture: context

To complete during framing: context, main components, external dependencies.
`,
    tech: `# Technical file: purpose

To complete during framing: chosen stack, constraints, environments.
`,
  },
} as const;

/**
 * Initial structure of the spec repository, set in a single commit: manifest, skeletons and one
 * `.gitkeep` per empty folder. No example entity (it would pollute the index and the consistency
 * rules). Pure and deterministic: same inputs, same files in the same order.
 */
export function buildInitialSpecFiles(input: SpecScaffoldInput): FileWrite[] {
  const name = input.projectName.trim();
  const texts = TEXTS[input.contentLocale ?? "fr"];
  return [
    {
      path: "koklo.project.yaml",
      content: `projet: ${quoted(input.projectSlug)}
organisation: ${quoted(input.organizationSlug)}
spec_version: ${input.versioned ? 3 : 2}
extends: []
repos: []
`,
    },
    { path: "README.md", content: texts.readme(name) },
    { path: "architecture/overview/01-contexte.md", content: texts.overview },
    { path: "tech/cahier-technique/01-objet.md", content: texts.tech },
    { path: "domain/roles.yaml", content: "roles: []\n" },
    { path: "design/rules.yaml", content: "version: 1\n" },
    ...EMPTY_DIRECTORIES.map((directory) => ({ path: `${directory}/.gitkeep`, content: "" })),
  ];
}
