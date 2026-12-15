import { EmitError } from "./errors.ts";

/** Emission refusal of a `security/` file: `path` is the pointer of the value, never copied. */
export class EmitSecurityError extends EmitError {
  static readonly fallback = "fichier de sécurité invalide";
  constructor(message: string, path: string) {
    super("EmitSecurityError", message, path);
  }
}
