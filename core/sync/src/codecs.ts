import { PLANNABLE_KINDS } from "@koklo/contract";
import { slugOf } from "@koklo/domain";
import {
  DELIVERABLE_ITEM_FORMATS,
  DesignJourneySchema,
  DesignScreenListSchema,
  DesignScreenSchema,
  DesignSupportsSchema,
  DesignSystemSchema,
  emitDesignJourney,
  emitDesignScreen,
  emitDesignScreenList,
  emitDesignSupports,
  emitDesignSystem,
  emitFeatureMarkdown,
  emitFunctionalFeature,
  emitFunctionalGroup,
  emitIdeaPage,
  emitIdeaVersion,
  emitMockup,
  emitMockupDocument,
  emitVersionContentYaml,
  emitVersionsYaml,
  FeatureSchema,
  FunctionalFeatureSchema,
  FunctionalGroupSchema,
  IdeaPageSchema,
  IdeaVersionSchema,
  type ItemFormat,
  ideaPageFileOf,
  journeySlugOf,
  MOCKUP_DOCUMENT_FILE,
  MOCKUP_FILE,
  MockupDocumentSchema,
  MockupSchema,
  mockupDocumentKeyOf,
  mockupDocumentPathOf,
  mockupKeyOf,
  mockupPathOf,
  type PlannedFor,
  parseDesignJourney,
  parseDesignScreen,
  parseDesignScreenList,
  parseDesignSupports,
  parseDesignSystem,
  parseFeatureMarkdown,
  parseFunctionalFeature,
  parseFunctionalGroup,
  parseIdeaPageMarkdown,
  parseIdeaVersionYaml,
  parseLegacyDesignScreen,
  parseMockup,
  parseMockupDocument,
  parseVersionContentYaml,
  parseVersionsYaml,
  splitPlannedFor,
  VersionContentSchema,
  VersionsFileSchema,
  withPlannedFor,
} from "@koklo/schema";

export type EntityData = Record<string, unknown>;

export type ParseResult =
  | {
      readonly ok: true;
      readonly key: string;
      readonly data: EntityData;
      /** What the file's `planned_for` says; absent when the file carries none. */
      readonly plannedFor?: PlannedFor;
      /**
       * The file is in an older format of its kind, at the path it keeps (a legacy French table, KO-1301): once read,
       * Koklo writes it again in the current format at the next commit.
       */
      readonly legacy?: boolean;
    }
  | { readonly ok: false; readonly message: string };

/**
 * Passage between a database row and a spec file, for an item kind. Files are no longer the
 * working form: they are produced from the rows at commit time, and read back only to import a
 * push made outside Koklo.
 */
export interface Codec {
  readonly kind: string;
  /** Validates an entered value and returns its normalized form, or a readable message. */
  validate(data: unknown): { ok: true; data: EntityData } | { ok: false; message: string };
  /** Stable key of the item (its identifier in the spec). */
  keyOf(data: EntityData): string;
  /** Path of a new item, relative to the spec's root. */
  pathOf(key: string, data: EntityData): string;
  /** Does this codec read this file (path relative to the spec's root)? */
  owns(path: string): boolean;
  /** The file of the item; `plannedFor` adds its `planned_for` line (null: "Later"). */
  emit(data: EntityData, plannedFor?: PlannedFor): string;
  parse(path: string, content: string): ParseResult;
  /**
   * Items of this kind are frozen once written: a change that comes in from git to an item Koklo already holds is
   * not applied, it is recorded as a conflict (and Koklo's value goes back to git unless someone decides otherwise).
   */
  readonly immutable?: boolean;
  /** Items of this kind are planned for a version (`PLANNABLE_KINDS`): their files may carry `planned_for`. */
  readonly plannable?: boolean;
  /**
   * The path the file takes at the next commit, when what the element says now puts it elsewhere (a feature moved to
   * another group). The old file is removed by the same commit.
   */
  relocate?(data: EntityData, path: string): string;
  /**
   * The module whose files these are (KO-1301): they are read from and written to git only while that module is on
   * (`functional`, `design` since KO-701, `data`…); without it, what is in the repository is left alone.
   */
  readonly module?: string;
  /**
   * The spec format the kind comes with (KO-1301): the first commit that holds one of its changes moves the manifest up
   * to that format (`design` 4, the mockups 5, the engine's deliverables 6). Left out: a kind of format 3 or below.
   */
  readonly format?: number;
  /**
   * The file is in an older format of its kind (a legacy `S-01.json` screen): once it is read, Koklo writes it again in
   * the current format at the next commit (`relocate` gives its new path), which is the migration to format 4.
   */
  migrates?(path: string): boolean;
  /**
   * The file is written from tables of the database (`versions.yaml`): it is planned for no version, and a push that
   * changes it is not imported, Koklo's content goes back to git.
   */
  readonly generated?: boolean;
}

/**
 * For a plannable kind, adds `planned_for`, which is not part of the data, to what the codec reads and, when asked, to
 * what it writes. Any other kind is left as it is.
 */
function planned(codec: Codec): Codec {
  if (!PLANNABLE_KINDS.includes(codec.kind) && codec.plannable !== true) return codec;
  return {
    ...codec,
    plannable: true,
    emit: (data, plannedFor) => {
      const content = codec.emit(data);
      return plannedFor === undefined ? content : withPlannedFor(content, plannedFor);
    },
    parse(path, content) {
      const split = splitPlannedFor(content);
      if (split.invalid) return { ok: false, message: `${path}: planned_for is no version` };
      const parsed = codec.parse(path, split.content);
      if (!parsed.ok || split.plannedFor === undefined) return parsed;
      return { ...parsed, plannedFor: split.plannedFor };
    },
  };
}

function checked(
  parsed:
    | { success: true; data: unknown }
    | { success: false; error: { issues: readonly { path: PropertyKey[]; message: string }[] } },
): { ok: true; data: EntityData } | { ok: false; message: string } {
  if (parsed.success) return { ok: true, data: parsed.data as EntityData };
  const issue = parsed.error.issues[0];
  return { ok: false, message: `${issue?.path.join(".") ?? ""} : ${issue?.message ?? "invalid"}` };
}

function readable(
  parsed:
    | { ok: true; value: { id: string } }
    | { ok: false; issues: readonly { message: string }[] },
): ParseResult {
  if (!parsed.ok) {
    return { ok: false, message: parsed.issues.map((issue) => issue.message).join(" ; ") };
  }
  return { ok: true, key: parsed.value.id, data: parsed.value as unknown as EntityData };
}

export const featureCodec: Codec = planned({
  kind: "feature",
  validate(data) {
    const parsed = FeatureSchema.safeParse(data);
    if (parsed.success) return { ok: true, data: parsed.data as EntityData };
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: `${issue?.path.join(".") ?? ""} : ${issue?.message ?? "invalide"}`,
    };
  },
  keyOf: (data) => String(data.id),
  pathOf: (key, data) => `features/${key}-${slugOf(data.titre, "feature")}.md`,
  owns: (path) => /^features\/[^/]+\.md$/.test(path),
  emit: (data) => emitFeatureMarkdown(FeatureSchema.parse(data)),
  parse(path, content) {
    const parsed = parseFeatureMarkdown(path, content);
    if (!parsed.ok) {
      return { ok: false, message: parsed.issues.map((issue) => issue.message).join(" ; ") };
    }
    return { ok: true, key: parsed.value.id, data: parsed.value as EntityData };
  },
});

/**
 * The `idea-page` kind, declared by the idea module (`entities`): one Markdown file per page, `idea/<slug>.md`.
 * `_index.yaml` and `_synthese.md` live in the same folder but are not pages, so this codec does not own them.
 */
export const ideaPageCodec: Codec = {
  kind: "idea-page",
  validate(data) {
    const parsed = IdeaPageSchema.safeParse(data);
    if (parsed.success) {
      // Normalised to what the file keeps, so the stored data and the file read back are the same: the file has only
      // the date of the last change, and no body for a text that is only whitespace.
      const { updatedAt, contentMd } = parsed.data;
      const normal = {
        ...parsed.data,
        updatedAt: updatedAt.slice(0, 10),
        contentMd: contentMd.trim() === "" ? "" : contentMd,
      };
      return { ok: true, data: normal as EntityData };
    }
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: `${issue?.path.join(".") ?? ""} : ${issue?.message ?? "invalid"}`,
    };
  },
  keyOf: (data) => String(data.id),
  pathOf: (key) => `idea/${key}.md`,
  owns: (path) => /^idea\/[a-z0-9][^/]*\.md$/.test(path),
  emit: (data) => emitIdeaPage(ideaPageFileOf(IdeaPageSchema.parse(data))),
  parse(path, content) {
    const parsed = parseIdeaPageMarkdown(path, content);
    if (!parsed.ok) {
      return { ok: false, message: parsed.issues.map((issue) => issue.message).join(" ; ") };
    }
    return { ok: true, key: parsed.value.id, data: parsed.value as EntityData };
  },
};

/**
 * The `idea-version` kind, declared by the idea module (`entities`): a frozen version of the idea, one YAML file per
 * number, `idea/versions/<number>.yaml`. The key is the number.
 */
export const ideaVersionCodec: Codec = {
  kind: "idea-version",
  immutable: true,
  validate(data) {
    const parsed = IdeaVersionSchema.safeParse(data);
    if (parsed.success) return { ok: true, data: parsed.data as EntityData };
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: `${issue?.path.join(".") ?? ""} : ${issue?.message ?? "invalid"}`,
    };
  },
  keyOf: (data) => String(data.number),
  pathOf: (key) => `idea/versions/${key}.yaml`,
  owns: (path) => /^idea\/versions\/[1-9][0-9]*\.yaml$/.test(path),
  emit: (data) => emitIdeaVersion(IdeaVersionSchema.parse(data)),
  parse(path, content) {
    const parsed = parseIdeaVersionYaml(path, content);
    if (!parsed.ok) {
      return { ok: false, message: parsed.issues.map((issue) => issue.message).join(" ; ") };
    }
    // The file's name is its key: a file `3.yaml` that says it is version 1 would shadow another version.
    if (path !== `idea/versions/${parsed.value.number}.yaml`) {
      return {
        ok: false,
        message: `${path}: the version number ${parsed.value.number} does not match the file name`,
      };
    }
    return { ok: true, key: String(parsed.value.number), data: parsed.value as EntityData };
  },
};

/** The kind of `versions.yaml`: one element per project, written from `project_versions`. */
export const VERSIONS_KIND = "project-versions";
export const VERSIONS_KEY = "versions";

export const versionsCodec: Codec = {
  kind: VERSIONS_KIND,
  generated: true,
  validate(data) {
    const parsed = VersionsFileSchema.safeParse(data);
    if (parsed.success) return { ok: true, data: parsed.data as EntityData };
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      message: `${issue?.path.join(".") ?? ""} : ${issue?.message ?? "invalid"}`,
    };
  },
  keyOf: () => VERSIONS_KEY,
  pathOf: () => "versions.yaml",
  owns: (path) => path === "versions.yaml",
  emit: (data) => emitVersionsYaml(VersionsFileSchema.parse(data)),
  parse(path, content) {
    const parsed = parseVersionsYaml(path, content);
    if (!parsed.ok) {
      return { ok: false, message: parsed.issues.map((issue) => issue.message).join(" ; ") };
    }
    return { ok: true, key: VERSIONS_KEY, data: parsed.value as EntityData };
  },
};

/** The kind of `versions/vX.Y.Z/content.yaml` (KO-606): one element per signed version, keyed by its number. */
export const VERSION_CONTENT_KIND = "version-content";

const CONTENT_PATH = /^versions\/v((?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2})\/content\.yaml$/;

/**
 * `versions/vX.Y.Z/content.yaml`: what the client signed (ADR 0003), written from `version_entities` in the signature's
 * transaction. Generated like `versions.yaml`: a push that changes it is not imported, Koklo's content goes back.
 */
export const versionContentCodec: Codec = {
  kind: VERSION_CONTENT_KIND,
  generated: true,
  validate: (data) => checked(VersionContentSchema.safeParse(data)),
  keyOf: (data) => String(data.version),
  pathOf: (key) => `versions/v${key}/content.yaml`,
  owns: (path) => CONTENT_PATH.test(path),
  emit: (data) => emitVersionContentYaml(VersionContentSchema.parse(data)),
  parse(path, content) {
    const parsed = parseVersionContentYaml(path, content);
    if (!parsed.ok) {
      return { ok: false, message: parsed.issues.map((issue) => issue.message).join(" ; ") };
    }
    if (CONTENT_PATH.exec(path)?.[1] !== parsed.value.version) {
      return { ok: false, message: `${path}: the version does not match the folder` };
    }
    return { ok: true, key: parsed.value.version, data: parsed.value as EntityData };
  },
};

export class CodecRegistry {
  readonly #byKind = new Map<string, Codec>();

  constructor(codecs: readonly Codec[]) {
    for (const codec of codecs) this.#byKind.set(codec.kind, codec);
  }

  get(kind: string): Codec {
    const codec = this.#byKind.get(kind);
    if (!codec) throw new Error(`genre d'élément inconnu : ${kind}`);
    return codec;
  }

  /** The kinds of a module (`functional`, `design`, `data`…), synced only while that module is on. */
  kindsOf(module: string): string[] {
    return [...this.#byKind.values()].filter((codec) => codec.module === module).map((c) => c.kind);
  }

  /** The modules whose kinds are synced only while they are on. */
  modules(): string[] {
    return [...new Set([...this.#byKind.values()].flatMap((codec) => codec.module ?? []))];
  }

  /** The kinds planned for a version (`planned_for`): `PLANNABLE_KINDS` and the ones a deliverable declares. */
  plannableKinds(): string[] {
    return [...this.#byKind.values()].filter((codec) => codec.plannable).map((c) => c.kind);
  }

  /**
   * The moves of the manifest, lowest first (KO-1301): the move to format `to` comes with the first commit that holds a
   * change of a kind of that format or above, and applies to a manifest at `to - 1`. A commit holding a Data table thus
   * takes a format 3 repository to 6 through 4 and 5, as a mockup took it to 5 through 4 (format 4 is format 3 plus the
   * Design's files, 5 plus the mockups', 6 plus the deliverables': nothing moves but the legacy files rewritten as read).
   */
  formatMoves(): { readonly from: number; readonly to: number; readonly kinds: string[] }[] {
    const codecs = [...this.#byKind.values()];
    const formats = [...new Set(codecs.flatMap((codec) => codec.format ?? []))].sort(
      (a, b) => a - b,
    );
    return formats.map((to) => ({
      from: to - 1,
      to,
      kinds: codecs.filter((codec) => (codec.format ?? 0) >= to).map((codec) => codec.kind),
    }));
  }

  has(kind: string): boolean {
    return this.#byKind.has(kind);
  }

  forPath(path: string): Codec | undefined {
    for (const codec of this.#byKind.values()) if (codec.owns(path)) return codec;
    return undefined;
  }
}

/** The `functional.group` kind of the Functional module (KO-403): one file per group, `functional/<group>/_group.md`. */
export const functionalGroupCodec: Codec = {
  kind: "functional.group",
  module: "functional",
  validate: (data) => checked(FunctionalGroupSchema.safeParse(data)),
  keyOf: (data) => String(data.id),
  pathOf: (key) => `functional/${key}/_group.md`,
  owns: (path) => /^functional\/[a-z0-9][^/]*\/_group\.md$/.test(path),
  emit: (data) => emitFunctionalGroup(FunctionalGroupSchema.parse(data)),
  parse: (path, content) => readable(parseFunctionalGroup(path, content)),
};

/**
 * The `functional.feature` kind: one file per feature, in its group's folder, its criteria inside. The file's name keeps
 * the title it was created with; the folder follows the group the feature is in.
 */
export const functionalFeatureCodec: Codec = planned({
  kind: "functional.feature",
  module: "functional",
  validate: (data) => checked(FunctionalFeatureSchema.safeParse(data)),
  keyOf: (data) => String(data.id),
  pathOf: (key, data) =>
    `functional/${String(data.group)}/${key}-${slugOf(String(data.title), "feature")}.md`,
  relocate: (data, path) => `functional/${String(data.group)}/${path.split("/").at(-1)}`,
  owns: (path) => /^functional\/[a-z0-9][^/]*\/F-\d{3,}[^/]*\.md$/.test(path),
  emit: (data) => emitFunctionalFeature(FunctionalFeatureSchema.parse(data)),
  parse: (path, content) => readable(parseFunctionalFeature(path, content)),
});

/** A file that holds the one element of its kind in a project, under a fixed key. */
function keyed(
  key: string,
  parsed: { ok: true; value: object } | { ok: false; issues: readonly { message: string }[] },
): ParseResult {
  if (!parsed.ok) {
    return { ok: false, message: parsed.issues.map((issue) => issue.message).join(" ; ") };
  }
  return { ok: true, key, data: parsed.value as EntityData };
}

/** The design system (KO-701): one element per project, `design/system.yaml`. */
export const designSystemCodec: Codec = {
  kind: "design.system",
  module: "design",
  format: 4,
  validate: (data) => checked(DesignSystemSchema.safeParse(data)),
  keyOf: () => "system",
  pathOf: () => "design/system.yaml",
  owns: (path) => path === "design/system.yaml",
  emit: (data) => emitDesignSystem(DesignSystemSchema.parse(data)),
  parse: (path, content) => keyed("system", parseDesignSystem(path, content)),
};

/** The supports the screens are drawn and validated on (KO-701, KO-706): `design/supports.yaml`. */
export const designSupportsCodec: Codec = {
  kind: "design.supports",
  module: "design",
  format: 4,
  validate: (data) => checked(DesignSupportsSchema.safeParse(data)),
  keyOf: () => "supports",
  pathOf: () => "design/supports.yaml",
  owns: (path) => path === "design/supports.yaml",
  emit: (data) => emitDesignSupports(DesignSupportsSchema.parse(data)),
  parse: (path, content) => keyed("supports", parseDesignSupports(path, content)),
};

/** Where the list of screens stands (KO-701, KO-707): `design/screens.yaml`. */
export const designScreenListCodec: Codec = {
  kind: "design.screen-list",
  module: "design",
  format: 4,
  validate: (data) => checked(DesignScreenListSchema.safeParse(data)),
  keyOf: () => "list",
  pathOf: () => "design/screens.yaml",
  owns: (path) => path === "design/screens.yaml",
  emit: (data) => emitDesignScreenList(DesignScreenListSchema.parse(data)),
  parse: (path, content) => keyed("list", parseDesignScreenList(path, content)),
};

const LEGACY_SCREEN = /^design\/screens\/S-[^/]*\.json$/;
const screenPathOf = (key: string) => `design/screens/${key}.yaml`;

/**
 * One screen (KO-701): `design/screens/S-01.yaml`. A legacy `S-01.json` (spec v1) is read too, and written back as
 * `S-01.yaml` at the next commit. A screen is planned for a version as a feature is (KO-708): its file ends with
 * `planned_for`.
 */
export const designScreenCodec: Codec = planned({
  kind: "design.screen",
  module: "design",
  format: 4,
  validate: (data) => checked(DesignScreenSchema.safeParse(data)),
  keyOf: (data) => String(data.id),
  pathOf: (key) => screenPathOf(key),
  owns: (path) => /^design\/screens\/S-\d{2,4}\.yaml$/.test(path) || LEGACY_SCREEN.test(path),
  relocate: (data, path) => (LEGACY_SCREEN.test(path) ? screenPathOf(String(data.id)) : path),
  migrates: (path) => LEGACY_SCREEN.test(path),
  emit: (data) => emitDesignScreen(DesignScreenSchema.parse(data)),
  parse: (path, content) =>
    readable(
      LEGACY_SCREEN.test(path)
        ? parseLegacyDesignScreen(path, content)
        : parseDesignScreen(path, content),
    ),
});

/**
 * A journey (KO-701): `design/flows/P-<slug>.yaml`, the existing flow kind with English keys. A legacy journey in the
 * same folder does not parse here and is left alone.
 */
export const designJourneyCodec: Codec = {
  kind: "design.journey",
  module: "design",
  format: 4,
  validate: (data) => checked(DesignJourneySchema.safeParse(data)),
  keyOf: (data) => String(data.id),
  pathOf: (key) => `design/flows/P-${journeySlugOf(key)}.yaml`,
  owns: (path) => /^design\/flows\/P-[a-z0-9]+(?:-[a-z0-9]+)*\.yaml$/.test(path),
  emit: (data) => emitDesignJourney(DesignJourneySchema.parse(data)),
  parse(path, content) {
    const parsed = parseDesignJourney(path, content);
    if (!parsed.ok) return readable(parsed);
    // The file's name is its key: `P-a.yaml` saying it is `P-b` would shadow another journey.
    if (path !== `design/flows/${parsed.value.id}.yaml`) {
      return {
        ok: false,
        message: `${path}: the journey ${parsed.value.id} does not match the file name`,
      };
    }
    return readable(parsed);
  },
};

/**
 * A screen's mockup (sprint 8, KO-801, KO-802): `design/mockups/S-05.yaml`, keyed by its screen, the revision drawn.
 * Part of the Design spec, so it is synced only while `design` is previewed (the Mockups module requires it); the
 * first commit that holds one moves the repository to `spec_version: 5`.
 */
export const mockupCodec: Codec = {
  kind: "mockups.mockup",
  // The mockups' files are part of the Design spec: synced while `design` is on (the Mockups module requires it).
  module: "design",
  format: 5,
  validate: (data) => checked(MockupSchema.safeParse(data)),
  keyOf: (data) =>
    mockupKeyOf(String(data.screen), typeof data.evolution === "string" ? data.evolution : null),
  pathOf: (key) => mockupPathOf(key),
  owns: (path) => MOCKUP_FILE.test(path),
  emit: (data) => emitMockup(MockupSchema.parse(data)),
  parse(path, content) {
    const parsed = parseMockup(path, content);
    if (!parsed.ok) return keyed("", parsed);
    // The file's name is its key: `S-05.yaml` saying it draws `S-06` would shadow another screen's mockup, and a
    // mockup in `v0.2.0/` says it is drawn for v0.2.0 (KO-810).
    const key = mockupKeyOf(parsed.value.screen, parsed.value.evolution);
    if (path !== mockupPathOf(key)) {
      return {
        ok: false,
        message: `${path}: the mockup of ${parsed.value.screen} does not match the file name`,
      };
    }
    return keyed(key, parsed);
  },
};

/**
 * One support's document of a mockup (KO-802): `design/mockups/S-05/phone.html`, keyed `S-05/phone`, its HTML kept as
 * it is. The Mockups module sanitizes a document before writing it, and again before handing it to a screen: one
 * pushed through git is read as it is, and only ever rendered in a frame without scripts or origin.
 */
export const mockupDocumentCodec: Codec = {
  kind: "mockups.document",
  // The mockups' files are part of the Design spec: synced while `design` is on (the Mockups module requires it).
  module: "design",
  format: 5,
  validate: (data) => checked(MockupDocumentSchema.safeParse(data)),
  keyOf: (data) =>
    mockupDocumentKeyOf(
      String(data.screen),
      String(data.support) as "phone" | "desktop" | "tablet",
      typeof data.evolution === "string" ? data.evolution : null,
    ),
  pathOf: (key) => mockupDocumentPathOf(key),
  owns: (path) => MOCKUP_DOCUMENT_FILE.test(path),
  emit: (data) => emitMockupDocument(MockupDocumentSchema.parse(data)),
  parse(path, content) {
    const parsed = parseMockupDocument(path, content);
    if (!parsed.ok) return parsed;
    return { ok: true, key: parsed.key, data: parsed.value as unknown as EntityData };
  },
};

/**
 * The codec of an item kind of the engine's deliverables (KO-1301), from its format in `@koklo/schema`: synced only while
 * its module is on (the kind's prefix unless said otherwise), plannable when the format says so, and a legacy file it
 * reads (a French table) is written again in English at the next commit, at the same path.
 */
export function deliverableCodec(
  format: ItemFormat<unknown>,
  options: { readonly module?: string } = {},
): Codec {
  const issues = (parsed: { readonly issues: readonly { readonly message: string }[] }) =>
    parsed.issues.map((issue) => issue.message).join(" ; ");
  return planned({
    kind: format.kind,
    module: options.module ?? format.kind.split(".")[0],
    format: format.format,
    ...(format.plannable ? { plannable: true } : {}),
    validate(data) {
      const parsed = format.validate(data);
      return parsed.ok
        ? { ok: true, data: parsed.value as EntityData }
        : { ok: false, message: issues(parsed) };
    },
    keyOf: (data) => format.keyOf(data),
    pathOf: (key) => format.pathOf(key),
    owns: (path) => format.owns(path),
    emit: (data) => format.emit(data),
    parse(path, content) {
      const parsed = format.parse(path, content);
      if (!parsed.ok) return { ok: false, message: issues(parsed) };
      return {
        ok: true,
        key: parsed.key,
        data: parsed.value as EntityData,
        ...(parsed.legacy ? { legacy: true } : {}),
      };
    },
  });
}

/** The codecs of the Data, Technical and Architecture deliverables (KO-1301), each under its module. */
export const deliverableCodecs = (): Codec[] =>
  Object.entries(DELIVERABLE_ITEM_FORMATS).flatMap(([module, formats]) =>
    formats.map((format) => deliverableCodec(format, { module })),
  );

/** Supported kinds: the Features deliverable first, the others are added one by one. */
export const defaultCodecs = (): CodecRegistry =>
  new CodecRegistry([
    featureCodec,
    functionalGroupCodec,
    functionalFeatureCodec,
    ideaPageCodec,
    ideaVersionCodec,
    versionsCodec,
    versionContentCodec,
    designSystemCodec,
    designSupportsCodec,
    designScreenListCodec,
    designScreenCodec,
    designJourneyCodec,
    mockupCodec,
    mockupDocumentCodec,
    ...deliverableCodecs(),
  ]);
