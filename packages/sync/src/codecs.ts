import { slugOf } from "@koklo/domain";
import { emitFeatureMarkdown, FeatureSchema, parseFeatureMarkdown } from "@koklo/schema";

export type EntityData = Record<string, unknown>;

export type ParseResult =
  | { readonly ok: true; readonly key: string; readonly data: EntityData }
  | { readonly ok: false; readonly message: string };

/**
 * Passage entre une ligne de la base et un fichier de la spec, pour un genre d'élément. Les fichiers ne sont plus la
 * forme de travail : ils sont produits à partir des lignes au moment du commit, et relus seulement pour importer un
 * push fait hors de Koklo.
 */
export interface Codec {
  readonly kind: string;
  /** Valide une valeur saisie et rend sa forme normalisée, ou un message lisible. */
  validate(data: unknown): { ok: true; data: EntityData } | { ok: false; message: string };
  /** Clé stable de l'élément (son identifiant dans la spec). */
  keyOf(data: EntityData): string;
  /** Chemin d'un nouvel élément, relatif à la racine de la spec. */
  pathOf(key: string, data: EntityData): string;
  /** Ce codec lit-il ce fichier (chemin relatif à la racine de la spec) ? */
  owns(path: string): boolean;
  emit(data: EntityData): string;
  parse(path: string, content: string): ParseResult;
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

/** Genres pris en charge : le livrable Fonctionnel d'abord, les autres s'ajoutent un par un. */
export const defaultCodecs = (): CodecRegistry => new CodecRegistry([featureCodec]);
