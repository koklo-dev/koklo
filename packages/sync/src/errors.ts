import type { EntityData } from "./codecs.ts";

/** L'élément a été modifié depuis la version que l'écran avait sous les yeux. */
export class VersionConflictError extends Error {
  readonly current: { readonly version: number; readonly data: EntityData | null };

  constructor(current: { version: number; data: EntityData | null }) {
    super("Cet élément a été modifié entretemps.");
    this.name = "VersionConflictError";
    this.current = current;
  }
}

export class EntityNotFoundError extends Error {
  constructor() {
    super("Élément introuvable.");
    this.name = "EntityNotFoundError";
  }
}

export class EntityExistsError extends Error {
  constructor() {
    super("Un élément avec cet identifiant existe déjà.");
    this.name = "EntityExistsError";
  }
}

export class InvalidEntityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidEntityError";
  }
}
