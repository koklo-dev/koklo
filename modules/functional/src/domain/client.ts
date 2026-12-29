import type { KitSpecVersion, KitVersionState } from "@koklo/kit";

/**
 * Pure rules of what the client reads of the Functional spec (KO-507): which version she was handed, whether she may
 * still validate it, and where each group stands for her.
 */

/** The states of a version she was never handed, or that the team took back before handing it again. */
const BEFORE_HER: ReadonlySet<KitVersionState> = new Set(["ideas", "framing"]);

/**
 * The version was handed to her and is not back in the agency's framing: she reads what it holds. The platform tells her
 * desktop by the same rule (`handedToClient` of `@koklo/contract`, `versionHanded` of `desktop.get`), so `Ce que fera
 * votre site` shows exactly while this module has a version for her.
 */
export const handedToClient = (version: KitSpecVersion): boolean =>
  Boolean(version.submitted) && !BEFORE_HER.has(version.state ?? "framing");

/**
 * The version she reads: the one waiting for her validation (`with_client`), else the latest one she was handed (signed
 * or sent back with her changes); null while none was. It does not follow the project's current version: after she
 * signed v0.1.0, v0.2.0 in framing is current and she still reads v0.1.0.
 */
export function clientVersionOf(versions: readonly KitSpecVersion[]): KitSpecVersion | null {
  const handed = versions.filter(handedToClient);
  return handed.find((version) => version.state === "with_client") ?? handed.at(-1) ?? null;
}

/** She validates a version only while it waits for her. */
export const validating = (version: KitSpecVersion | null): boolean =>
  version?.state === "with_client";

/**
 * Where a group stands for her: validated once a validation is recorded for the version, else to validate. KO-508 adds
 * `change_requested` (a change she asked for, until she validates the group).
 */
export const CLIENT_GROUP_STATES = ["to_validate", "validated", "change_requested"] as const;
export type ClientGroupState = (typeof CLIENT_GROUP_STATES)[number];

export const clientGroupState = (validated: boolean): ClientGroupState =>
  validated ? "validated" : "to_validate";
