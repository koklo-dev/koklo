/**
 * Ce dont la synchronisation a besoin de GitHub, et rien de plus. Un adaptateur branche ce port sur le fournisseur
 * réel (`@koklo/github`), un faux en mémoire sert aux tests (`@koklo/sync/testing`).
 */
export interface SpecGit {
  /** Tête de la branche suivie : SHA et message complet (pour reconnaître un commit de Koklo). */
  head(): Promise<{ readonly sha: string; readonly message: string }>;
  /** Fichiers d'un commit, chemins depuis la racine du dépôt, avec le SHA de leur blob. */
  listFiles(ref: string): Promise<readonly { readonly path: string; readonly sha: string }[]>;
  readFile(ref: string, path: string): Promise<string>;
  /**
   * Un commit au-dessus de `expectedHeadSha`, sans forcer. `content: null` supprime le fichier.
   * @throws HeadMovedError si la branche a bougé
   */
  commit(request: {
    readonly expectedHeadSha: string;
    readonly message: string;
    readonly files: readonly { readonly path: string; readonly content: string | null }[];
  }): Promise<string>;
}

/** La branche a bougé (push fait hors de Koklo) : importer puis recommencer. */
export class HeadMovedError extends Error {
  constructor() {
    super("La branche a bougé pendant l'écriture.");
    this.name = "HeadMovedError";
  }
}

/** Panne passagère (5xx, quota, réseau) : nouvel essai à délai croissant, rien n'est défait. */
export class TransientGitError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "TransientGitError";
  }
}

/** Panne durable (accès retiré, dépôt introuvable, branche protégée) : la synchronisation est bloquée. */
export class PermanentGitError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "PermanentGitError";
  }
}
