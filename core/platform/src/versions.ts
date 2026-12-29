/**
 * A project's versions (ADR 0002, ADR 0003): a version is a basket of spec elements, not a stage of the project. This
 * file is the pure part of the model (numbers, the current version, the content of a version) and what the
 * `versions.*` operations take and give. The API implements `run`; `core/sync` writes `versions.yaml` and
 * `planned_for`.
 */
import { oc } from "@orpc/contract";
import { z } from "zod";
import { oneLine } from "./core-operations.ts";
import type { ProjectStage } from "./schemas.ts";

export const VERSION_STATES = [
  "ideas",
  "framing",
  "with_client",
  "changes_requested",
  "validated",
  "construction",
  "acceptance",
  "delivered",
] as const;
export const VersionState = z.enum(VERSION_STATES);
export type VersionState = z.infer<typeof VersionState>;

/** The states of a version the client has signed: its content no longer changes. */
const SIGNED_STATES: ReadonlySet<VersionState> = new Set([
  "validated",
  "construction",
  "acceptance",
  "delivered",
]);
export const isSigned = (state: VersionState): boolean => SIGNED_STATES.has(state);

/** The states of a version the client was never handed, or that the team took back before handing it again. */
const BEFORE_CLIENT: ReadonlySet<VersionState> = new Set(["ideas", "framing"]);

/**
 * A version was handed to the client (submitted, KO-506) and is not back in the agency's framing: waiting for her, signed,
 * or sent back with her changes. The Functional module reads her version by the same rule (`clientVersionOf`, KO-507).
 */
export const handedToClient = (version: {
  readonly state: VersionState;
  readonly submitted: boolean;
}): boolean => version.submitted && !BEFORE_CLIENT.has(version.state);

/**
 * The element kinds that are planned for a version: a positive list. The idea comes before any version, so its pages
 * and frozen versions are not on it. A kind added here is added to the insert trigger of `spec_entities` too
 * (migration `project-versions`).
 */
export const PLANNABLE_KINDS: readonly string[] = ["feature", "functional.feature"];

export interface VersionNumber {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

/** `0.1.0`, without the `v` the screens and files add. */
export const formatVersion = ({ major, minor, patch }: VersionNumber): string =>
  `${major}.${minor}.${patch}`;

const NUMBER = /^v?(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/;

/** Reads `0.2.0` or `v0.2.0`; undefined for anything else. */
export function parseVersion(text: string): VersionNumber | undefined {
  const match = NUMBER.exec(text);
  if (!match) return undefined;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

export const compareVersions = (a: VersionNumber, b: VersionNumber): number =>
  a.major - b.major || a.minor - b.minor || a.patch - b.patch;

/**
 * The version a project is working on: the lowest one the client has not signed, or the highest one when all are
 * signed. Undefined for a project with no version.
 */
export function currentVersionOf<Version extends VersionNumber & { readonly state: VersionState }>(
  versions: readonly Version[],
): Version | undefined {
  const sorted = [...versions].sort(compareVersions);
  return sorted.find((version) => !isSigned(version.state)) ?? sorted.at(-1);
}

const STAGE_OF_STATE: Readonly<Record<VersionState, ProjectStage>> = {
  ideas: "idea",
  framing: "framing",
  with_client: "validation",
  changes_requested: "framing",
  validated: "validation",
  construction: "construction",
  acceptance: "acceptance",
  delivered: "delivery",
};

/**
 * The stage a project is told to be at, from its current version. The first version of a project starts in framing, but
 * while the idea is not published the project is still told at the idea, as it always was.
 */
export function stageOfVersion(
  version: { readonly state: VersionState },
  facts: { readonly first: boolean; readonly ideaPublished: boolean },
): ProjectStage {
  if (version.state === "framing" && facts.first && !facts.ideaPublished) return "idea";
  return STAGE_OF_STATE[version.state];
}

/** What `resolveVersion` needs of a spec element. */
export interface PlannedElement {
  /** null: "Later", in no version. */
  readonly plannedVersionId: string | null;
  readonly retiredInVersionId: string | null;
}

/**
 * The content of a version (ADR 0003): the elements planned for it or for a lower one, and not retired in it (an element
 * retired in a version is gone from that version on; lower versions keep it). Elements planned for "Later" are in none.
 * Evolutions (`spec_evolutions`) come with sprint 6.
 */
export function resolveVersion<Element extends PlannedElement>(
  elements: readonly Element[],
  versions: readonly (VersionNumber & { readonly id: string })[],
  versionId: string,
): Element[] {
  const byId = new Map(versions.map((version) => [version.id, version]));
  const target = byId.get(versionId);
  if (!target) throw new Error(`Unknown version ${versionId}`);
  const notAfter = (id: string) => {
    const version = byId.get(id);
    return version !== undefined && compareVersions(version, target) <= 0;
  };
  return elements.filter(
    (element) =>
      element.plannedVersionId !== null &&
      notAfter(element.plannedVersionId) &&
      !(element.retiredInVersionId !== null && notAfter(element.retiredInVersionId)),
  );
}

/** The module id and permissions of the versions operations; `modules/versions` takes them over in sprint 6. */
export const VERSIONS_MODULE_ID = "versions";
/** Read the versions (the agency's roles); create one (Owner and Admin, ADR 0003). The client side has neither. */
export const VERSIONS_PERMISSIONS = ["versions.read", "versions.manage"] as const;

/** A version as the operations give it. */
export const ProjectVersion = z.object({
  id: z.uuid(),
  /** `0.1.0`. */
  number: z.string(),
  title: z.string(),
  goal: z.string(),
  state: VersionState,
  /** The one the project is working on: the lowest unsigned. */
  current: z.boolean(),
  createdAt: z.string(),
});
export type ProjectVersion = z.infer<typeof ProjectVersion>;

const line = (max: number) => z.string().transform(oneLine).pipe(z.string().max(max));

export const versionOperationSpecs = {
  list: {
    id: "versions.list",
    summary:
      "Lists a project's versions by number, each with its title, goal and state; `current` marks the one being worked on (the lowest the client has not signed).",
    permission: "versions.read",
    effect: "read",
    input: z.object({ projectId: z.uuid() }),
    output: z.object({ versions: z.array(ProjectVersion) }),
  },
  create: {
    id: "versions.create",
    summary:
      "Opens a new version of a project, at the Ideas stage, so that elements can be planned for it. Without a number, the next minor after the highest one is taken (0.1.0 gives 0.2.0).",
    permission: "versions.manage",
    effect: "write",
    input: z.object({
      projectId: z.uuid(),
      /** `0.2.0` or `v0.2.0`. */
      number: z
        .string()
        .trim()
        .refine((value) => parseVersion(value) !== undefined, {
          message: "A version number such as 0.2.0",
        })
        .optional(),
      title: line(120).pipe(z.string().min(1)),
      /** What the version is for, in one sentence. */
      goal: line(500).default(""),
    }),
    output: ProjectVersion,
  },
} as const;

/** The screen door: `/rpc/versions/list`, `/rpc/versions/create`. */
export const versionsContract = {
  versions: {
    list: oc.input(versionOperationSpecs.list.input).output(versionOperationSpecs.list.output),
    create: oc
      .input(versionOperationSpecs.create.input)
      .output(versionOperationSpecs.create.output),
  },
};
export type VersionsContract = typeof versionsContract;
