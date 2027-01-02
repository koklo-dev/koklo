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
 * The element kinds that are features: what a version's "N fonctionnalités" counts and lists (KO-601).
 */
export const FEATURE_KINDS: readonly string[] = ["feature", "functional.feature"];

/**
 * The item kinds the engine's deliverables declare plannable (KO-1301), by module: their items, not their groups file
 * nor their summary. Each is a format of `@koklo/schema` with `plannable: true`; the sync's tests check both lists agree.
 */
export const DELIVERABLE_PLANNABLE_KINDS: Readonly<Record<string, readonly string[]>> = {
  data: ["data.table", "data.sample"],
  technical: [
    "technical.choice",
    "technical.operation",
    "technical.requirement",
    "technical.environment",
  ],
  architecture: ["architecture.component", "architecture.adr", "architecture.flow"],
};

/**
 * The element kinds that are planned for a version: a positive list. The idea comes before any version, so its pages
 * and frozen versions are not on it. The Design's screens are planned like the features (KO-708), and so are the items
 * a deliverable declares plannable (KO-1301). A kind added here is added to the insert trigger of `spec_entities` too
 * (migrations `project-versions`, `plannable-design-screen`, `plannable-deliverable-items`).
 */
export const PLANNABLE_KINDS: readonly string[] = [
  ...FEATURE_KINDS,
  "design.screen",
  ...Object.values(DELIVERABLE_PLANNABLE_KINDS).flat(),
];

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
 * The number Koklo proposes for a new version (KO-601): the minor after the highest one (0.3.0 gives 0.4.0), 0.1.0 for a
 * project with none. `versions.create` takes it when no number is given.
 */
export function nextVersionOf(versions: readonly VersionNumber[]): VersionNumber {
  const highest = [...versions].sort(compareVersions).at(-1);
  return highest
    ? { major: highest.major, minor: highest.minor + 1, patch: 0 }
    : { major: 0, minor: 1, patch: 0 };
}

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
 * A planned evolution (ADR 0003, KO-604): the full content of an element as it will be from a later version on, written
 * without touching the element's base.
 */
export interface PlannedEvolution<Data = unknown> {
  readonly entityId: string;
  readonly versionId: string;
  readonly data: Data;
}

/** An element of a version's content, in its state at that version: `evolvedIn` names the evolution applied. */
export type ResolvedElement<Element> = Element & { readonly evolvedIn?: string };

/**
 * The content of a version (ADR 0003): the elements planned for it or for a lower one, and not retired in it (an element
 * retired in a version is gone from that version on; lower versions keep it). Elements planned for "Later" are in none.
 * Each element is in its state at that version: the evolution of the highest version not above it replaces its data
 * (`evolvedIn` then says which one), else its base stays. Evolutions need elements with an `id` and `data`.
 */
export function resolveVersion<Element extends PlannedElement>(
  elements: readonly Element[],
  versions: readonly (VersionNumber & { readonly id: string })[],
  versionId: string,
  evolutions: readonly PlannedEvolution[] = [],
): ResolvedElement<Element>[] {
  const byId = new Map(versions.map((version) => [version.id, version]));
  const target = byId.get(versionId);
  if (!target) throw new Error(`Unknown version ${versionId}`);
  const notAfter = (id: string) => {
    const version = byId.get(id);
    return version !== undefined && compareVersions(version, target) <= 0;
  };
  // The evolution each element takes at this version: the highest one not above it.
  const applied = new Map<string, PlannedEvolution>();
  for (const evolution of evolutions) {
    if (!notAfter(evolution.versionId)) continue;
    const held = applied.get(evolution.entityId);
    const version = byId.get(evolution.versionId) as VersionNumber;
    if (!held || compareVersions(version, byId.get(held.versionId) as VersionNumber) > 0) {
      applied.set(evolution.entityId, evolution);
    }
  }
  return elements
    .filter(
      (element) =>
        element.plannedVersionId !== null &&
        notAfter(element.plannedVersionId) &&
        !(element.retiredInVersionId !== null && notAfter(element.retiredInVersionId)),
    )
    .map((element) => {
      const id = (element as { readonly id?: unknown }).id;
      const evolution = typeof id === "string" ? applied.get(id) : undefined;
      // An evolution is above its element's base: one at or below it is stale and left out.
      if (!evolution || !isAbove(evolution.versionId, element.plannedVersionId, byId)) {
        return element;
      }
      return { ...element, data: evolution.data, evolvedIn: evolution.versionId };
    });
}

function isAbove(
  versionId: string,
  baseId: string | null,
  byId: ReadonlyMap<string, VersionNumber>,
): boolean {
  const version = byId.get(versionId);
  const base = baseId === null ? undefined : byId.get(baseId);
  return version !== undefined && base !== undefined && compareVersions(version, base) > 0;
}

/**
 * Where an element may have an evolution (ADR 0003, KO-604): in a version above its base, that the client has not signed.
 * Undefined when it may; else why not: `later` (an element of no version has no base to evolve), `notAbove` (the version
 * is its base's or a lower one: write it in place), `signed`.
 */
export function evolutionRefusal(
  base: (VersionNumber & { readonly state: VersionState }) | undefined,
  target: VersionNumber & { readonly state: VersionState },
): "later" | "notAbove" | "signed" | undefined {
  if (!base) return "later";
  if (compareVersions(target, base) <= 0) return "notAbove";
  if (isSigned(target.state)) return "signed";
  return undefined;
}

/**
 * Whether the client may sign a version now as far as order goes (ADR 0003, KO-605): every lower-numbered version is
 * signed (a deleted one is gone from the list), because the content of v0.2.0 includes that of v0.1.0. Undefined when it
 * may; else the lowest unsigned version below it, which comes first.
 */
export function isSignable<Version extends VersionNumber & { readonly state: VersionState }>(
  version: VersionNumber,
  versions: readonly Version[],
): { readonly signable: true } | { readonly signable: false; readonly first: Version } {
  const first = [...versions]
    .sort(compareVersions)
    .find((other) => compareVersions(other, version) < 0 && !isSigned(other.state));
  return first ? { signable: false, first } : { signable: true };
}

/**
 * The version a signed one hands its content on to (KO-605): the lowest version above it, whatever its state. Its
 * planned evolutions fold into the working copy when the lower one is signed. Undefined when none is above.
 */
export function nextAbove<Version extends VersionNumber>(
  version: VersionNumber,
  versions: readonly Version[],
): Version | undefined {
  return [...versions].sort(compareVersions).find((other) => compareVersions(other, version) > 0);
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

/**
 * What a version holds, as `Toutes les versions` says it (KO-601): the elements planned for it alone, the features of its
 * content (planned for it or a lower version, not retired), and the deliverables frozen for it. A version with a frozen
 * deliverable is framed: its line gives the features and deliverables; any other, the elements planned for it.
 */
export const VersionContent = z.object({
  planned: z.number().int(),
  features: z.number().int(),
  deliverables: z.number().int(),
});
export type VersionContent = z.infer<typeof VersionContent>;

export const versionOperationSpecs = {
  list: {
    id: "versions.list",
    summary:
      "Lists a project's versions by number, each with its title, goal, state, content (elements planned for it, features of its content, deliverables frozen for it) and whether the client signed its acceptance report (`accepted`); `current` marks the one being worked on (the lowest the client has not signed). Also gives the version the person's desktop follows (`followed`, KO-603), the count of elements planned for no version (`later`, the ideas kept for later), the number Koklo proposes for a new version (`proposed`, the minor after the highest), the first name of the client who validates, and whether the person may open a version (`canManage`).",
    permission: "versions.read",
    effect: "read",
    input: z.object({ projectId: z.uuid() }),
    output: z.object({
      versions: z.array(
        ProjectVersion.extend({
          content: VersionContent,
          /** The client signed its acceptance report (KO-1010): the badge reads "recette signée" (KO-1012). */
          accepted: z.boolean().optional(),
          /** When it went live (Delivery, KO-1105); null before. */
          deliveredAt: z.string().nullable().optional(),
        }),
      ),
      /** Elements planned for no version: "Plus tard". */
      later: z.number().int(),
      /** `0.4.0`: the number `versions.create` takes when none is given. */
      proposed: z.string(),
      /** The first name of the project's client who validates ("chez Marie"); null when the project has none. */
      client: z.string().nullable(),
      /** Whether the person may open a version (`versions.manage`). */
      canManage: z.boolean(),
      /**
       * The version the person's desktop follows (KO-603): the one picked in the badge's menu, else the current one;
       * null for a project with no version.
       */
      followed: z.string().nullable(),
    }),
  },
  create: {
    id: "versions.create",
    summary:
      "Opens a new version of a project, at the Ideas stage, beside the others, so that elements can be planned for it; the team is told. Without a number, the next minor after the highest one is taken (0.1.0 gives 0.2.0). Refused when the number is taken, or below the last signed version.",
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
      /** A short name; the screen asks only for the number and the goal, so it may be left out. */
      title: line(120).default(""),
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
