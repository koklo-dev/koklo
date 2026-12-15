/** Emission error: `path` is the JSON pointer of the refused value (root: empty string). */
export class EmitError extends Error {
  readonly path: string;

  constructor(name: string, message: string, path: string) {
    super(`${message} (${path === "" ? "racine" : path})`);
    this.name = name;
    this.path = path;
  }
}
