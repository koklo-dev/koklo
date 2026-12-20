import { slugOf } from "@koklo/domain";
import {
  emitFeatureMarkdown,
  emitIdeaPage,
  emitIdeaVersion,
  FeatureSchema,
  IdeaPageSchema,
  IdeaVersionSchema,
  ideaPageFileOf,
  parseFeatureMarkdown,
  parseIdeaPageMarkdown,
  parseIdeaVersionYaml,
} from "@koklo/schema";

export type EntityData = Record<string, unknown>;

export type ParseResult =
  | { readonly ok: true; readonly key: string; readonly data: EntityData }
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
  emit(data: EntityData): string;
  parse(path: string, content: string): ParseResult;
  /**
   * Items of this kind are frozen once written: a change that comes in from git to an item Koklo already holds is
   * not applied, it is recorded as a conflict (and Koklo's value goes back to git unless someone decides otherwise).
   */
  readonly immutable?: boolean;
}

export const featureCodec: Codec = {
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
};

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

  has(kind: string): boolean {
    return this.#byKind.has(kind);
  }

  forPath(path: string): Codec | undefined {
    for (const codec of this.#byKind.values()) if (codec.owns(path)) return codec;
    return undefined;
  }
}

/** Supported kinds: the Features deliverable first, the others are added one by one. */
export const defaultCodecs = (): CodecRegistry =>
  new CodecRegistry([featureCodec, ideaPageCodec, ideaVersionCodec]);
