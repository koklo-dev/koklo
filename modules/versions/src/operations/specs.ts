import {
  DELIVERABLES,
  deliverableMeasure,
  REVIEWABLE_DELIVERABLES,
  versionDiffChange,
  z,
} from "@koklo/kit";
import { VERSION_STATES, VERSION_STEPS } from "../domain/page.ts";
import { message } from "../messages.ts";

/**
 * The Versions module's operations (KO-506), without their `run`: they read and write the versions, their deliverables
 * and their submissions, core tables a module does not reach, so the API implements them
 * (`apps/api/src/operations/versions.ts`), like `framing.overview`.
 */

const VersionNumber = z.string().trim().max(32);

const input = z.object({
  projectId: z.uuid(),
  /** `0.1.0` or `v0.1.0`; the current version when left out. */
  version: VersionNumber.optional(),
});

/** The deliverables of the version's content: the framing folder's, Versions aside. */
const ContentDeliverable = z.enum(DELIVERABLES).exclude(["versions"]);

/**
 * A part of what the client receives, with its counts. Only parts with content are given: the Functional spec now; the
 * screens (sprints 7 and 8) and the agency's summaries (sprint 13) join with their deliverables.
 */
const Part = z.object({
  id: z.enum(["functional"]),
  groups: z.number().int(),
  features: z.number().int(),
});

/**
 * How far the client got with a part: KO-507 records her validations per group and fills `validated`; until then it is
 * 0 out of the groups she will validate.
 */
const Progress = z.object({
  part: z.enum(["functional"]),
  validated: z.number().int(),
  total: z.number().int(),
});

/**
 * A change the client asked for on the version (KO-508), as the deliverable that records it gives it: the part (and
 * item) it is about, her words, when, who asked, and the team's answer. `answerWith` is the operation that answers it
 * (the deliverable's own, `functional.answerChange`), null when the person may not answer or it was answered.
 */
const ChangeRequest = z.object({
  id: z.string(),
  deliverable: z.enum(REVIEWABLE_DELIVERABLES),
  /** The group it is about, by its title, and the feature she asked from, if any. */
  part: z.string(),
  item: z.string().nullable(),
  text: z.string(),
  at: z.string(),
  /** Who asked (a display name); null for a former member. */
  author: z.string().nullable(),
  answer: z.object({ text: z.string(), at: z.string(), by: z.string().nullable() }).nullable(),
  answerWith: z.string().nullable(),
  /** The version the answer planned the change in (`0.2.0`, KO-607); null when it did not. */
  plannedIn: z.string().nullable(),
});

export const getSpec = {
  id: "versions.get",
  summary:
    "Gives one version of a project (the current one unless `version` names another, such as 0.2.0): its title, goal and state, the project's other versions, its five steps (framing, validation, construction, acceptance, delivery) with the current one, its content (each deliverable with its state and counts), what the client will receive, whether it can be submitted to the client and what keeps it from it (`blockers`), the client who validates, the project's name and when its idea was published, and once submitted who submitted it, when, the note sent, whether the client may be reminded today, how far the client got, and the changes she asked for with the team's answers (`changes`, each with the operation that answers it).",
  permission: "versions.read",
  effect: "read",
  input,
  output: z.object({
    version: z.object({
      number: z.string(),
      title: z.string(),
      goal: z.string(),
      state: z.enum(VERSION_STATES),
      /** When it was opened (ISO instant), which the page of a version says (KO-602). */
      createdAt: z.string(),
    }),
    /**
     * Every version of the project by number: the window's sidebar, and what a version's page says of the others ("en
     * même temps que v0.1.0 et v0.2.0", "Elle avance à côté de v0.1.0", KO-602).
     */
    versions: z.array(
      z.object({ number: z.string(), state: z.enum(VERSION_STATES), current: z.boolean() }),
    ),
    steps: z.array(
      z.object({ id: z.enum(VERSION_STEPS), state: z.enum(["done", "current", "todo"]) }),
    ),
    /** The framing's count: deliverables frozen out of those to freeze, and when the last one was frozen. */
    framing: z.object({
      frozen: z.number().int(),
      total: z.number().int(),
      frozenAt: z.string().nullable(),
    }),
    contents: z.array(
      z.object({
        deliverable: ContentDeliverable,
        state: z.enum(["todo", "in_progress", "frozen", "dismissed"]),
        /** What the frozen Functional spec holds; null for any other deliverable, or while it is not frozen. */
        counts: z
          .object({
            groups: z.number().int(),
            features: z.number().int(),
            criteria: z.number().int(),
          })
          .nullable(),
        /**
         * What any other deliverable holds for the version, counted in the Kit's words (`6 tables · 31 champs`), as its
         * module's `framing` participation says it (KO-1302); empty when it says nothing.
         */
        measures: z.array(deliverableMeasure),
      }),
    ),
    /** What the client will receive: only the parts with content. */
    receives: z.array(Part),
    /** Why it cannot be submitted (`submitted`: it already was); empty when it can. */
    blockers: z.array(z.enum(["submitted", "notFrozen", "toReview", "reviewHidden", "noClient"])),
    /** Koklo's proposals still waiting in the Review for the version. */
    toReview: z.number().int(),
    /** The client account that validates (an arrived Client); null when the project has none. */
    client: z
      .object({ name: z.string(), firstName: z.string(), company: z.string().nullable() })
      .nullable(),
    /** The version as handed to the client; null before. */
    submission: z
      .object({
        at: z.string(),
        /** Who submitted it; null for a former member. */
        by: z.string().nullable(),
        note: z.string(),
        remindedAt: z.string().nullable(),
        /** False when an email already went to the client today: "Relancer" is refused until tomorrow. */
        remindable: z.boolean(),
      })
      .nullable(),
    progress: z.array(Progress),
    changes: z.array(ChangeRequest),
    /** Whether the person may submit and remind (`versions.manage`). */
    canManage: z.boolean(),
    /**
     * The project, as the desktop's project card names it (KO-603): its name, and when its idea was published (ISO
     * instant; null before).
     */
    project: z.object({ name: z.string(), ideaPublishedAt: z.string().nullable() }),
    /**
     * The client's signature once she signed (KO-605): when, who (a display name; null for a former member), the
     * fingerprint of the content she signed, and the tag of the spec repository (`spec-v0.1.0`, KO-606): pending until
     * Koklo sets it, set (on commit `sha`), or failed after its retries. `reason` says why the last try did not set it:
     * the sync had not committed the signature yet, GitHub did not answer, GitHub refuses Koklo's writes, or a tag of
     * that name was set by hand. Null while unsigned.
     */
    signature: z
      .object({
        at: z.string(),
        by: z.string().nullable(),
        fingerprint: z.string().nullable(),
        tag: z.object({
          name: z.string(),
          state: z.enum(["pending", "set", "failed"]),
          sha: z.string().nullable(),
          reason: z.enum(["sync", "unreachable", "blocked", "taken"]).nullable(),
        }),
      })
      .nullable(),
    /**
     * A `spec-vX.Y.Z` tag of this version's number that someone set by hand on the spec repository (ADR 0002, KO-606):
     * reported, never imported; the commit it points to. Null when there is none (as last seen by the tag job).
     */
    handTag: z.object({ name: z.string(), sha: z.string() }).nullable(),
  }),
} as const;

export type VersionPage = z.infer<typeof getSpec.output>;

/** The note to the client, kept as typed (paragraphs included), at most a few lines. */
const Note = z
  .string()
  .max(2000)
  .transform((value) => value.replace(/[^\P{Cc}\n]+/gu, "").trim());

const submitted = z.object({
  /** `0.1.0`. */
  version: z.string(),
  state: z.enum(VERSION_STATES),
  /** When it was submitted, or the reminder sent (ISO instant). */
  at: z.string(),
});

export type VersionSent = z.infer<typeof submitted>;

export const submitSpec = {
  id: "versions.submit",
  summary:
    "Submits a version to the project's client to validate (the current one unless `version` names another): it moves to with_client and the client gets one email with the note and a link to her project. Refused while the Functional spec is not frozen for the version, while Koklo's proposals wait in the Review, when the project has no client account, or when it was already submitted.",
  permission: "versions.manage",
  effect: "irreversible",
  input: input.extend({ note: Note.default("") }),
  output: submitted,
  log: ({ output }: { output: VersionSent }) =>
    message("versions.log.submitted", { version: output.version }),
} as const;

export const remindSpec = {
  id: "versions.remind",
  summary:
    "Sends the client the email of a version waiting for her validation again (the current one unless `version` names another). Once a day at most, the submission's own email counted.",
  permission: "versions.manage",
  effect: "irreversible",
  input,
  output: submitted,
  log: ({ output }: { output: VersionSent }) =>
    message("versions.log.reminded", { version: output.version }),
} as const;

/** One line of text: spaces folded, at most `max` characters. */
const line = (max: number) =>
  z
    .string()
    .transform((value) => value.replaceAll(/\s+/g, " ").trim())
    .pipe(z.string().max(max));

/**
 * Where an element planned for a version comes from (KO-602), as "D'où elle vient" says it: `noted` by a team member,
 * `client` an idea the client wrote, `idea` drawn from the idea's pages (`kept`: kept there for a later version), and
 * `requested`, a change the client asked for that was planned in the version (KO-607, with evolutions). `by` is a first
 * name, null when unknown; `at` an ISO instant.
 */
export const ElementOrigin = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("noted"), by: z.string().nullable(), at: z.string() }),
  z.object({ kind: z.literal("client"), by: z.string().nullable(), at: z.string() }),
  z.object({ kind: z.literal("idea"), page: z.string(), kept: z.boolean() }),
  z.object({ kind: z.literal("requested"), by: z.string().nullable(), at: z.string() }),
]);
export type ElementOrigin = z.infer<typeof ElementOrigin>;

/**
 * An element of a version, or of "Plus tard" (KO-602). `change`: `new`, planned for this version itself; `modified`, an
 * element of a lower version whose evolution is planned for this one (KO-604 writes evolutions). `state`: `toFrame`
 * while its deliverable is not frozen for the version, `frozen` once it is, `unplanned` for an element of no version.
 * `open` is the window and page of its sheet.
 */
export const VersionElement = z.object({
  /** The deliverable it belongs to: the Functional spec now; the others join with their modules. */
  deliverable: z.enum(DELIVERABLES).exclude(["versions"]),
  /** `F-031`. */
  id: z.string(),
  title: z.string(),
  change: z.enum(["new", "modified"]),
  origin: ElementOrigin,
  state: z.enum(["toFrame", "frozen", "unplanned"]),
  open: z.object({ app: z.string(), path: z.string() }),
});
export type VersionElement = z.infer<typeof VersionElement>;

export const elementsSpec = {
  id: "versions.elements",
  summary:
    'Lists the elements planned for one version of a project (`version`, such as 0.3.0), or for no version (`version` null: "Plus tard", the ideas kept for later): each with its deliverable, number and title, whether it is new in that version or a modification of an element of a lower version, where it comes from (noted by whom and when, an idea of the client, drawn from the idea, asked for by the client), its state (to frame, frozen, without a version) and the window that opens it.',
  permission: "versions.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    /** `0.3.0` or `v0.3.0`; null: the elements planned for no version. */
    version: VersionNumber.nullable(),
  }),
  output: z.object({
    /** `0.3.0`; null for "Plus tard". */
    version: z.string().nullable(),
    elements: z.array(VersionElement),
  }),
} as const;

export type VersionElements = z.infer<typeof elementsSpec.output>;

const changed = z.object({
  /** `0.3.0`, after the change. */
  version: z.string(),
  title: z.string(),
  goal: z.string(),
  state: z.enum(VERSION_STATES),
});

export type VersionChanged = z.infer<typeof changed>;

export const updateSpec = {
  id: "versions.update",
  summary:
    "Changes an unsigned version of a project (`version`, such as 0.3.0): its number (`number`; refused when taken, below the last signed version, or once the version was handed to the client), its title, its goal, or moves it from the ideas to framing (`state` framing). Refused once the client signed it. The elements planned for it follow a new number.",
  permission: "versions.manage",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    version: VersionNumber,
    number: VersionNumber.optional(),
    title: line(120).optional(),
    goal: line(500).optional(),
    /** Only from the ideas to framing. */
    state: z.literal("framing").optional(),
  }),
  output: changed,
  log: ({ output }: { output: VersionChanged }) =>
    message("versions.log.updated", { version: output.version }),
} as const;

const deleted = z.object({
  /** The version deleted, `0.3.0`. */
  version: z.string(),
  /** Where its elements went: a version number, null for "Plus tard". */
  movedTo: z.string().nullable(),
  /** How many elements moved. */
  moved: z.number().int(),
});

export type VersionDeleted = z.infer<typeof deleted>;

export const deleteSpec = {
  id: "versions.delete",
  summary:
    'Deletes an unsigned version of a project (`version`, such as 0.3.0) for good. The elements planned for it move to `moveTo` (another unsigned version, or null for "Plus tard") in the same transaction, each change logged. Refused once the client signed it, and for the project\'s last version.',
  permission: "versions.manage",
  effect: "irreversible",
  input: z.object({
    projectId: z.uuid(),
    version: VersionNumber,
    /** Where its elements go: another version's number, or null for "Plus tard". */
    moveTo: VersionNumber.nullable(),
  }),
  output: deleted,
  log: ({ output }: { output: VersionDeleted }) =>
    output.movedTo === null
      ? message("versions.log.deletedLater", { version: output.version, count: output.moved })
      : message("versions.log.deleted", {
          version: output.version,
          to: output.movedTo,
          count: output.moved,
        }),
} as const;

const followed = z.object({
  /** The version the person's desktop follows now, `0.2.0`. */
  version: z.string(),
  /** It is the project's current version (the lowest unsigned): the desktop moves on with it once it is signed. */
  current: z.boolean(),
});

export type VersionFollowed = z.infer<typeof followed>;

export const followSpec = {
  id: "versions.follow",
  summary:
    "Chooses the version of a project the person's desktop follows (`version`, such as 0.2.0; null for the current version): the desktop's badge, project card, apps and \"To decide\" show that version, and a new element is planned for it unless the client signed it. Kept per person and per project, across sessions. Following the current version (or null) keeps the desktop on the current one as versions get signed.",
  permission: "versions.read",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    /** `0.2.0` or `v0.2.0`; null: the current version. */
    version: VersionNumber.nullable(),
  }),
  output: followed,
  log: ({ output }: { output: VersionFollowed }) =>
    message("versions.log.followed", { version: output.version }),
} as const;

const approved = z.object({
  /** `0.1.0`. */
  version: z.string(),
  state: z.literal("validated"),
  /** When she signed (ISO instant). */
  at: z.string(),
  /** The fingerprint of the content signed: SHA-256 of its elements' fingerprints (ADR 0002). */
  fingerprint: z.string(),
  /** How many elements the signed content holds. */
  elements: z.number().int(),
});

export type VersionApproved = z.infer<typeof approved>;

export const approveSpec = {
  id: "versions.approve",
  summary:
    "The client signs the version handed to her (KO-605; `version` names it, such as 0.1.0, else the one waiting for her): its content is copied with its fingerprint and no longer changes, the version moves to validated, the changes planned for the next version become the working copy, the team is told and Koklo then sets the tag on the spec repository. Only the client signs, in her own name. Refused unless the version waits for her, every part she receives is validated, and every lower version is signed. It cannot be undone.",
  permission: "versions.validate",
  effect: "irreversible",
  // Signing is a human gesture (KO-911): no agent token signs, whatever its person's role.
  humanOnly: true,
  input: z.object({ projectId: z.uuid(), version: VersionNumber.optional() }),
  output: approved,
  log: ({ output }: { output: VersionApproved }) =>
    message("versions.log.signed", {
      version: output.version,
      fingerprint: output.fingerprint.slice(0, 12),
    }),
} as const;

const building = z.object({
  /** `0.1.0`. */
  version: z.string(),
  state: z.enum(["construction", "acceptance", "delivered"]),
  /** False when it was already being built (or further on): nothing changed. */
  changed: z.boolean(),
});

export type VersionBuilding = z.infer<typeof building>;

export const markBuildingSpec = {
  id: "versions.markBuilding",
  summary:
    "Marks a signed version as being built (KO-902): it moves from validated to construction, so Versions and the project's badge say \"en construction\" (`versions.yaml` follows). The Tickets app calls it when the version's tickets are created (tickets.create). `version` names it, such as 0.1.0. Refused for a version the client has not signed; a version already in construction, acceptance or delivered is left as it is (`changed` false).",
  permission: "versions.build",
  effect: "write",
  input: z.object({ projectId: z.uuid(), version: VersionNumber }),
  output: building,
  log: ({ output }: { output: VersionBuilding }) =>
    output.changed ? message("versions.log.building", { version: output.version }) : null,
} as const;

const acceptance = z.object({
  /** `0.1.0`. */
  version: z.string(),
  state: z.enum(["acceptance", "delivered"]),
  /** False when it was already in acceptance (or delivered): nothing changed. */
  changed: z.boolean(),
});

export type VersionAcceptance = z.infer<typeof acceptance>;

export const markAcceptanceSpec = {
  id: "versions.markAcceptance",
  summary:
    "Marks a version being built as in acceptance (KO-1002): it moves from construction to acceptance, so Versions and the project's badge say \"en recette\" (`versions.yaml` follows). The Acceptance app calls it when the team opens the version's acceptance campaign (acceptance.open). `version` names it, such as 0.1.0. Refused for a version that is not being built yet; a version already in acceptance or delivered is left as it is (`changed` false).",
  permission: "versions.build",
  effect: "write",
  input: z.object({ projectId: z.uuid(), version: VersionNumber }),
  output: acceptance,
  log: ({ output }: { output: VersionAcceptance }) =>
    output.changed ? message("versions.log.acceptance", { version: output.version }) : null,
} as const;

const accepted = z.object({
  /** `0.1.0`. */
  version: z.string(),
  /** The commit the client's signature is tied to, and when she signed. */
  commit: z.string(),
  at: z.string(),
  /** False when it was already accepted on that commit: nothing changed. */
  changed: z.boolean(),
});

export type VersionAccepted = z.infer<typeof accepted>;

export const markAcceptedSpec = {
  id: "versions.markAccepted",
  summary:
    "Records that the client accepted a version in acceptance on a commit (KO-1010): when she signed its acceptance report and the commit her signature is tied to (7 to 40 hexadecimal characters), which Versions, the badges and the `koklo/version` check read. The Acceptance app calls it when the client signs (acceptance.sign): the client's own, and no agent does it (kit.error.humanOnly). `version` names it, such as 0.1.0. Refused for a version that is not in acceptance; the same commit again changes nothing (`changed` false).",
  permission: "acceptance.sign",
  effect: "write",
  humanOnly: true,
  input: z.object({
    projectId: z.uuid(),
    version: VersionNumber,
    commit: z
      .string()
      .trim()
      .regex(/^[0-9a-fA-F]{7,40}$/)
      .transform((value) => value.toLowerCase()),
  }),
  output: accepted,
  log: ({ output }: { output: VersionAccepted }) =>
    output.changed
      ? message("versions.log.accepted", {
          version: output.version,
          commit: output.commit.slice(0, 7),
        })
      : null,
} as const;

/** A version as the diff names it: its number and its state. */
const DiffSide = z.object({ number: z.string(), state: z.enum(VERSION_STATES) });

/** An element that changes, with the deliverable whose module gave it (the Functional spec in sprint 6). */
export const DiffChange = versionDiffChange.extend({ deliverable: ContentDeliverable });
export type DiffChange = z.infer<typeof DiffChange>;

export const diffSpec = {
  id: "versions.diff",
  summary:
    "What changes from one version of a project to another, element by element (ADR 0003): `to` is the version whose changes are read (such as 0.2.0), `from` the version compared with, the one just below `to` when left out (any two versions may be compared). Each element new in `to`, modified (what changed: how many of its criteria out of how many, its own fields) or retired, with its deliverable and group, its lines before and after, whether the client asked for it, and its sheet; then the counts. A signed version is read as the client signed it. Each deliverable gives its own part (the Functional spec in this version of Koklo).",
  permission: "versions.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    /** `0.2.0` or `v0.2.0`. */
    to: VersionNumber,
    /** `0.1.0` or `v0.1.0`; the version just below `to` when left out. */
    from: VersionNumber.optional(),
  }),
  output: z.object({
    from: DiffSide,
    to: DiffSide,
    /** By deliverable, then as each deliverable orders them (group, then number). */
    changes: z.array(DiffChange),
    counts: z.object({
      new: z.number().int(),
      modified: z.number().int(),
      retired: z.number().int(),
      /** The deliverables with at least one change. */
      deliverables: z.number().int(),
    }),
  }),
} as const;

export type VersionDiffRead = z.infer<typeof diffSpec.output>;
