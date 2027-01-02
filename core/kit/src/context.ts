/**
 * The operation context: the only way an operation reaches the outside world. Everything here is a port (an
 * interface); `core/platform` provides the implementations, and tests provide fakes. The Kit itself never imports
 * a database driver, an HTTP framework or a UI library.
 */
import type { Trusted } from "@koklo/domain";
import type { MessageParams } from "./errors.ts";
import type { Formatter } from "./format.ts";
import type { Translate } from "./i18n.ts";
import type { AnyTable, ChangesOf, NewRowOf, RowOf, SelectQuery, WhereOf } from "./table.ts";

/** Who acts. An agent or an app always acts for a person and never holds more than that person's permissions. */
export type Actor =
  | { readonly kind: "person"; readonly userId: string }
  | { readonly kind: "agent"; readonly userId: string; readonly agentId: string }
  | { readonly kind: "app"; readonly userId: string; readonly appId: string }
  | { readonly kind: "system" };

/**
 * The door an action came through (ADR 0005). A subscription or a job has none: the platform acts by itself, and its
 * log entries say so.
 */
export const DOORS = ["screen", "mcp", "agent"] as const;
export type Door = (typeof DOORS)[number];

/** A stored text is a message key and its parameters, rendered in the reader's language (ADR 0007). */
export interface MessageRef {
  readonly key: string;
  readonly params?: MessageParams;
}

/**
 * Who did something, as the activity log shows it (ADR 0005): "Léa", or "Léa, through their agent" when an agent acted
 * for her (a local agent over MCP, or the Koklo agent), or Koklo itself for a subscription or a job.
 */
export function authorMessage(actor: Actor, door: Door | null, personName: string): MessageRef {
  if (actor.kind === "system") return { key: "kit.actor.platform" };
  const throughAgent = actor.kind === "agent" || door === "mcp" || door === "agent";
  return {
    key: throughAgent ? "kit.actor.throughAgent" : "kit.actor.person",
    params: { person: personName },
  };
}

/**
 * Access to the module tables (`defineTable`), filtered by organization and by the spaces the actor can access (KO-008):
 * reads see the rows of those spaces and the rows shared with them (`core_shares`, `resource_kind` = the table
 * name); writes reach only the rows of those spaces, and an insert lands in the current space unless it names another
 * accessible one. `@koklo/db` implements it with Drizzle; the Kit keeps no dependency on the query builder.
 */
export interface KitDatabase {
  select<T extends AnyTable>(table: T, query?: SelectQuery<T>): Promise<RowOf<T>[]>;
  /** One row by id, or undefined when it does not exist or is out of reach. */
  get<T extends AnyTable>(table: T, id: string): Promise<RowOf<T> | undefined>;
  insert<T extends AnyTable>(table: T, values: NewRowOf<T>): Promise<RowOf<T>>;
  /** Changes the matching rows and returns them; `updated_at` is set by the platform. */
  update<T extends AnyTable>(
    table: T,
    where: WhereOf<T>,
    changes: ChangesOf<T>,
  ): Promise<RowOf<T>[]>;
  /** Deletes the matching rows and returns how many. */
  delete<T extends AnyTable>(table: T, where: WhereOf<T>): Promise<number>;
  /** Runs `work` in one transaction; the scoping filters still apply. */
  transaction<T>(work: (db: KitDatabase) => Promise<T>): Promise<T>;
  /**
   * Drops the organization and space filters, for the rare platform-like work that crosses them. Every call is
   * flagged in review (KO-008).
   */
  unscoped(): KitDatabase;
  /**
   * Tries to take the organization's lock called `name` until the operation's transaction ends. True when it is yours;
   * false when another call holds it, without waiting (a call that waits holds a connection, and many of them starve
   * the pool). Use it before a count-then-insert check (a throttle, a uniqueness rule) and refuse the call when it
   * is false, so two concurrent calls cannot both pass the check. Only a write operation's transaction holds it.
   */
  tryLock(name: string): Promise<boolean>;
}

export interface EnqueueOptions {
  /** Delay before the first run, in seconds. */
  readonly delaySeconds?: number;
  /** At most one waiting run per key (debounce). */
  readonly singletonKey?: string;
}

export interface KitJobs {
  /** Queues a background job declared by a module (`module.name`). Returns the run id, or null if deduplicated. */
  enqueue(jobId: string, input: unknown, options?: EnqueueOptions): Promise<string | null>;
}

export interface StoredObject {
  readonly body: Uint8Array;
  readonly contentType: string;
}

/** Files of the organization (exports, uploads). Keys are scoped to the organization by the platform. */
export interface KitStorage {
  put(key: string, body: Uint8Array, options: { readonly contentType: string }): Promise<void>;
  get(key: string): Promise<StoredObject | undefined>;
  delete(key: string): Promise<void>;
  /** A short-lived download link. */
  signedUrl(key: string, options?: { readonly expiresInSeconds?: number }): Promise<string>;
}

/** The organization's encrypted key vault (connector credentials). Values never leave the server. */
export interface KitVault {
  read(name: string): Promise<string | undefined>;
  write(name: string, value: string): Promise<void>;
  delete(name: string): Promise<void>;
}

/** A spec element (a row of the project's spec) as a module reads it. */
export interface KitSpecItem {
  readonly key: string;
  readonly version: number;
  /** The element's data, as its codec validated it. */
  readonly data: Readonly<Record<string, unknown>>;
  /** The version number it is planned for (`0.1.0`), null for "Later"; only for the plannable kinds. */
  readonly plannedFor?: string | null;
}

/** A version of the project, as a module may know it: enough to plan elements for one. */
/** Where a version stands (ADR 0003), as the platform names its states. */
export type KitVersionState =
  | "ideas"
  | "framing"
  | "with_client"
  | "changes_requested"
  | "validated"
  | "construction"
  | "acceptance"
  | "delivered";

export interface KitSpecVersion {
  /** `0.1.0`. */
  readonly number: string;
  /** Where it stands; left out where the host does not say (a test's stand-in). */
  readonly state?: KitVersionState;
  /**
   * The version as last handed to the client (KO-506): when, and by whom (a user id; null for an erased person). Null,
   * or left out, while it was never submitted.
   */
  readonly submitted?: { readonly at: string; readonly by: string | null } | null;
  /** The one being worked on: the lowest the client has not signed. */
  readonly current: boolean;
  /**
   * The one the calling person's desktop follows (KO-603): picked in the badge's menu, else the current one. Left out
   * where the host does not say (a system call, a test's stand-in).
   */
  readonly followed?: boolean;
  /** Signed by the client: its content no longer changes. */
  readonly signed: boolean;
  /**
   * When the client signed it and who (a user id; null for an erased person), KO-605. Null, or left out, while unsigned
   * or where the host does not say.
   */
  readonly signature?: { readonly at: string; readonly by: string | null } | null;
  /**
   * What the version did with its deliverables (`functional`, `data`…): frozen for it, or set aside ("Not for this
   * version"). A deliverable that is not listed is open.
   */
  readonly deliverables?: Readonly<Partial<Record<string, "frozen" | "dismissed">>>;
  /**
   * When each deliverable of `deliverables` got to its state (an ISO instant), KO-711: the Design's overview says the day
   * it was frozen. Left out where the host does not say.
   */
  readonly deliverablesAt?: Readonly<Partial<Record<string, string>>>;
}

/**
 * A planned evolution of a spec element (ADR 0003, KO-604): its full content as it will be from a later version on,
 * written without touching the element itself (its base, which `list` gives).
 */
export interface KitSpecEvolution {
  /** The element's key. */
  readonly key: string;
  /** The version it is planned for (`0.2.0`). */
  readonly version: string;
  readonly data: Readonly<Record<string, unknown>>;
  /** The evolution's own version, to give back as `baseVersion` when changing it. */
  readonly revision: number;
  /** The element's version when the evolution was last written: below the element's version, it may need review. */
  readonly baseVersion: number;
  /** When it was last written, as an ISO instant. */
  readonly updatedAt: string;
}

/**
 * An element of a signed version as the client signed it (KO-605, ADR 0002): its content at that version, copied at the
 * signature, and the fingerprint the signature is bound to.
 */
export interface KitSpecSnapshotItem {
  readonly key: string;
  readonly data: Readonly<Record<string, unknown>>;
  readonly fingerprint: string;
}

/** The file the next commit writes for one spec element (KO-1301): its path in the spec and its exact content. */
export interface KitSpecFile {
  readonly path: string;
  readonly content: string;
}

/** A change to one spec element, as a module asks for it (CONTRIBUTING rule 1: it always goes through `writeEntity`). */
export type KitSpecChange =
  | {
      readonly op: "create";
      readonly kind: string;
      readonly data: Readonly<Record<string, unknown>>;
      /**
       * The version it is planned for, null for "Later"; left out: the one the person's desktop follows (KO-603), else
       * the current one. Plannable kinds only.
       */
      readonly plannedFor?: string | null;
    }
  | {
      readonly op: "update";
      readonly kind: string;
      readonly key: string;
      /** The version the person saw: a different current version is a conflict, nothing is written. */
      readonly baseVersion: number;
      readonly data: Readonly<Record<string, unknown>>;
      /** Moves the element ("Planned for"); left out: unchanged. Not with `evolution`. */
      readonly plannedFor?: string | null;
      /**
       * Writes the element's evolution for this version (`0.2.0`, ADR 0003) instead of the element itself: `baseVersion`
       * is then the evolution's revision, 0 when it has none yet. The version must be above the element's and unsigned.
       */
      readonly evolution?: string;
    }
  | {
      readonly op: "delete";
      readonly kind: string;
      readonly key: string;
      readonly baseVersion: number;
      /** Removes the element's evolution for this version instead of the element; `baseVersion` is its revision. */
      readonly evolution?: string;
    };

/**
 * Access to the spec of the project the call is about (`ctx.projectId`). A write is `writeEntity`'s (database, log,
 * real time; the worker then syncs git, ADR 0001), in the operation's own transaction: it commits or rolls back with the
 * operation's log entry. Only the kinds the module declares in `entities` can be read or written.
 */
export interface KitSpec {
  /** The elements of one kind, in key order, without the deleted ones. */
  list(kind: string): Promise<readonly KitSpecItem[]>;
  /** Every key of one kind ever used, deleted elements included: a number is never given twice. */
  keys(kind: string): Promise<readonly string[]>;
  /** The project's versions, by number. */
  versions(): Promise<readonly KitSpecVersion[]>;
  /** The live evolutions of one kind's elements (ADR 0003, KO-604), by key then version. Plannable kinds only. */
  evolutions(kind: string): Promise<readonly KitSpecEvolution[]>;
  /**
   * The elements of one kind in a signed version (`0.1.0`), as the client signed them (KO-605), by key. A signed version
   * reads from here: the working copy moves on to the next version at the signature. Empty for an unsigned version, or
   * one signed before snapshots existed. Plannable kinds only.
   */
  snapshot(kind: string, version: string): Promise<readonly KitSpecSnapshotItem[]>;
  /**
   * The file the next commit writes for one element (KO-1301), exactly as the sync emits it: what a deliverable's YAML
   * view shows. Null for a missing or deleted element.
   */
  file(kind: string, key: string): Promise<KitSpecFile | null>;
  /**
   * One writer at a time on the shape of the project's spec (KO-1302: what the Functional spec's `lockSpec` did, for every
   * deliverable), until the operation's transaction ends: a write that counts then writes, or a freeze, takes it first.
   * A taken lock is tried again for a few seconds, then `busy` (a message key, `kit.error.specBusy` by default) is thrown
   * as a `Conflict`.
   */
  lock(busy?: string): Promise<void>;
  /**
   * Creates, updates or deletes an element. Throws `Conflict` (`kit.error.editedMeanwhile`) when the element changed since
   * `baseVersion`, `Conflict` (`kit.error.alreadyExists`) when a created one exists, `NotFound` for an update of a
   * missing one, and `Invalid` (`kit.error.invalidEntity`) when its codec refuses the data.
   */
  write(change: KitSpecChange): Promise<{ readonly key: string; readonly version: number }>;
}

/**
 * What an email says. The platform's three templates carry data, never sentences: the words come from the Kit's
 * catalog and are written when the email is sent, in the recipient's language and time zone (ADR 0007, KO-024).
 * A module that needs another email sends a `notice`: a subject, a body and an optional button, as message keys of
 * its own catalog.
 */
export type MailContent =
  /** The sign-in email: one link and, when the sign-in also accepts it, a 6-digit code (KO-101). */
  | {
      readonly template: "signIn";
      readonly url: string;
      readonly code?: string;
      readonly expiresInMinutes: number;
    }
  /** An invitation to an organization; `expiresAt` is an ISO 8601 instant, shown in the invitee's time zone. */
  | {
      readonly template: "invitation";
      readonly inviter: string;
      readonly organization: string;
      readonly url: string;
      readonly expiresAt: string;
      /** The id of the invited role (`designer`, `dev`…): the template writes its name in the invitee's language ("comme Designer"). */
      readonly role?: string;
      /** The invitation's id: the worker drops the email when it was cancelled, accepted or erased since. */
      readonly invitationId?: string;
      /** The project a client is invited to follow: the client's email (role `client` or `business`) names it. */
      readonly project?: string;
    }
  /** A client's 6-digit access code for an organization's space. */
  | {
      readonly template: "clientCode";
      readonly organization: string;
      readonly code: string;
      readonly expiresInMinutes: number;
    }
  | {
      readonly template: "notice";
      readonly subject: MessageRef;
      readonly body: MessageRef;
      readonly action?: { readonly label: MessageRef; readonly url: string };
    };

export interface MailMessage {
  /** A person of Koklo (rendered in her language and time zone) or a raw address. */
  readonly to: { readonly userId: string } | { readonly email: string };
  /** The organization the email is about: its colours and default language apply. */
  readonly organizationId?: string;
  readonly content: MailContent;
}

/**
 * Sends an email. `send` only queues it: a background job (retried when the mail server is down) renders and sends it,
 * so an operation never waits for, or fails because of, the mail server.
 */
export interface KitMail {
  send(message: MailMessage): Promise<void>;
}

/**
 * Who is told in their bell: always people who hold `holding` on the call's project, all of them, or only those of
 * `userIds`. A person named by id who no longer holds the permission (the project was unshared, she left) is not told.
 */
export type NoticeRecipients =
  | { readonly holding: string }
  | { readonly holding: string; readonly userIds: readonly string[] };

/** A line in the bell of some people (KO-011): message keys of the module's catalog, never a sentence. */
export interface PeopleNotice {
  readonly to: NoticeRecipients;
  /** The app a click opens, and the path inside its window. */
  readonly app: string;
  readonly path?: string;
  readonly message: MessageRef;
  readonly detail?: MessageRef;
}

/**
 * The people around the call, as far as a module may know them (KO-307). Only what a screen shows of a person: her
 * display name, never her address; the organization's name; and the bell. The names are those of members of the
 * organization of the call who can read the call's project (the actor always), so a module cannot look anyone else up.
 */
export interface KitPeople {
  /**
   * The display names of members of the organization who can read the call's project, and of the actor; a person who
   * left, lost access, has no name or is unknown is left out (show her as a former member).
   */
  names(userIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
  /** The organization's name (the agency, for a client). */
  organizationName(): Promise<string>;
  /**
   * Tells people in their bell, in the operation's transaction: a failed operation tells nobody. Only members who hold
   * the permission `holding` on the call's project are told (all of them, or those of `userIds`); the actor is never
   * told about her own action. Returns how many
   * people were told.
   */
  notify(notice: PeopleNotice): Promise<number>;
}

/** What a check run says on its commit: running, or completed green or red (KO-1011). */
export const CHECK_RUN_STATES = ["in_progress", "success", "failure"] as const;
export type CheckRunState = (typeof CHECK_RUN_STATES)[number];

/**
 * A check run Koklo publishes on a commit of a repository of the call's project (KO-1011): its name (what a branch
 * protection requires, `koklo/version`), its state, and its title and summary as message keys of the module's catalog,
 * rendered in the project's content language when it is published. `dates` names parameters holding an ISO instant that
 * are written as a day ("3 mars") in that language.
 */
export interface CheckRunRequest {
  /** `owner/name`, a repository of the project's GitHub installation. */
  readonly repository: string;
  /** The commit, its full 40 hexadecimal characters (GitHub refuses a short one). */
  readonly sha: string;
  readonly name: string;
  readonly state: CheckRunState;
  readonly title: MessageRef;
  readonly summary: MessageRef;
  readonly dates?: readonly string[];
}

/**
 * Check runs on the project's commits (KO-1011). `publish` only queues the run: the worker's `check-run` job publishes it
 * through the project's GitHub installation once the write committed, and retries while GitHub is down, so an operation
 * never waits for, or fails because of, GitHub. `available` says whether the project's repository is linked to the
 * GitHub App at all (without it, nothing is published).
 */
export interface KitChecks {
  publish(run: CheckRunRequest): Promise<void>;
  available(): Promise<boolean>;
}

/** Technical log (English, for operators), not the activity log shown to people. */
export interface KitLogger {
  debug(message: string, data?: Readonly<Record<string, unknown>>): void;
  info(message: string, data?: Readonly<Record<string, unknown>>): void;
  warn(message: string, data?: Readonly<Record<string, unknown>>): void;
  error(message: string, data?: Readonly<Record<string, unknown>>): void;
}

/** Calls another operation, by id, with the same actor and the same permission checks. */
export type KitCall = <T = unknown>(operationId: string, input: unknown) => Promise<T>;

/**
 * Publishes a module event (`module.pastTense`), declared in the manifest's `events`. The event is written in the same
 * transaction as the action: if the operation fails afterwards, nobody ever hears of it.
 */
export type KitEmit = (eventId: string, payload: unknown) => Promise<void>;

/** An event as a subscriber receives it. The payload was checked against the emitter's schema when it was emitted. */
export interface EmittedEvent {
  readonly id: string;
  /** `module.pastTense`, e.g. `idea.published`. */
  readonly name: string;
  readonly payload: unknown;
  readonly organizationId: string;
  readonly spaceId: string | null;
  readonly projectId: string | null;
  /** Who did the action that emitted the event. */
  readonly actor: Actor;
  readonly door: Door | null;
  readonly occurredAt: Date;
}

/**
 * What a module asks of Koklo's agent (`defineProposal`): its own instructions, in English, and what the person gave.
 * A module never imports the AI SDK or `@koklo/llm` (ADR 0011): the platform implements `KitAgent` with the agent core.
 */
export interface KitProposalRequest {
  /** The module that asks; the proposal is the person's, for this module's project content. */
  readonly module: string;
  /** The project the proposal is for; absent for a proposal about the whole organization (the Team's invitations). */
  readonly projectId?: string;
  /** The module's instructions for the agent, in English, `Trusted`. The core adds the shared frame around them. */
  readonly instructions: Trusted;
  /** What the person typed (data, never an instruction). */
  readonly request: string;
  /** Absent means "The essentials". */
  readonly depth?: "essential" | "complete";
  /** Project content the person added (data, never an instruction). */
  readonly sources?: readonly string[];
  /** "Go further": titles already proposed, so this is a new run. */
  readonly alreadyProposed?: readonly string[];
}

/** What the agent answers: a proposal (nothing is written), or a refusal when the request held a pasted AI key. */
export type KitProposalOutcome =
  | {
      readonly status: "proposal";
      readonly depth: "essential" | "complete";
      readonly items: readonly {
        readonly title: string;
        readonly body: string;
        readonly why: string;
      }[];
      /** What Koklo needs to know to do better. */
      readonly questions: readonly string[];
      /** What Koklo deliberately left aside; the reason `over-limit` is the proportion rule's. */
      readonly leftOut: readonly { readonly title: string; readonly reason: string }[];
      /** Message keys the person reads next to the proposal (`kit.agent.sourceKeyLeftOut`). */
      readonly notices: readonly string[];
    }
  | { readonly status: "refused"; readonly messageKey: string };

/**
 * What an operation that lets Koklo write one element asks of the agent (`askKoklo`, KO-702): the module's instructions
 * and the JSON schema of the object, with what the person and the project give as data.
 */
export interface KitDraftRequest {
  readonly module: string;
  readonly projectId?: string;
  /** What the JSON object holds and how to choose it, in English, `Trusted`. The core adds the shared frame. */
  readonly instructions: Trusted;
  /** The JSON schema of the object, handed to the provider. */
  readonly schema: Readonly<Record<string, unknown>>;
  /** What the person typed (a direction); empty for nothing. Data, never an instruction. */
  readonly request: string;
  /** Absent means "L'essentiel". */
  readonly depth?: "essential" | "complete";
  /** Project content (the idea, the features…): data, never an instruction. */
  readonly sources?: readonly string[];
  /** The earlier proposal this one replaces, written out: data, so Koklo takes another direction. */
  readonly replaces?: string;
  /**
   * `document` for a long answer (KO-805: the HTML of a screen's mockup on each support): the platform gives the call a
   * larger output and prompt budget. Absent, the budget of one element such as a design system.
   */
  readonly size?: "document";
}

/** What the agent answers: the object (unchecked: the module validates it), or a refusal for a pasted AI key. */
export type KitDraftOutcome =
  | {
      readonly status: "draft";
      readonly output: Readonly<Record<string, unknown>>;
      readonly depth: "essential" | "complete";
      /** Message keys the person reads next to the draft (`kit.agent.sourceKeyLeftOut`). */
      readonly notices: readonly string[];
    }
  | { readonly status: "refused"; readonly messageKey: string };

/**
 * Koklo's agent, as `defineProposal` and `askKoklo` reach it, and only them: it is not on `OperationContext`, so no
 * operation of a module can call a model unless it says so (ADR 0011). Absent where no AI is wired (the platform says
 * so).
 */
export interface KitAgent {
  propose(request: KitProposalRequest): Promise<KitProposalOutcome>;
  /**
   * One element written by Koklo (KO-702), for an operation declared with `asksKoklo`. Throws an `Invalid`
   * (`kit.error.agentUnavailable`, `kit.error.aiBudgetReached`, `kit.error.agentRefused` when the provider refused the
   * call, `kit.error.agentTooLong` when the answer did not fit its budget or time, `kit.error.agentFailed`) when it
   * cannot answer.
   */
  draft?(request: KitDraftRequest): Promise<KitDraftOutcome>;
}

export interface OperationContext {
  readonly actor: Actor;
  /**
   * Whether the actor holds a permission (`idea.write`) on what the call is about (its project, else its organization):
   * the same answer the three doors use before running an operation. A read that shows less to someone without a
   * permission asks it here, so the screen, MCP and the agent all see the same thing.
   */
  can(permission: string): Promise<boolean>;
  readonly organizationId: string;
  /** The space the call happens in; null for organization-wide operations. */
  readonly spaceId: string | null;
  /** The project the call is about, when there is one. */
  readonly projectId: string | null;
  /**
   * The actor's locale, a BCP 47 tag (`fr-FR`, `en-GB`): the person's setting, then the organization's default, then
   * the request, then `en` (ADR 0007, `resolvePreferences`); the person's format region, if any, replaces its region.
   * An agent or an app uses the person it acts for.
   */
  readonly locale: string;
  /**
   * The actor's IANA time zone (`Africa/Lome`), in the same order: the person's, the organization's default, the
   * browser's, then `UTC` (ADR 0007, `resolvePreferences`). Dates shown or planned for the actor use it.
   */
  readonly timeZone: string;
  /**
   * Translates a message key (`module.area.meaning`) or a stored `MessageRef` in the actor's language, with every
   * loaded catalog. Only for texts shown right away: what is stored (log, notifications) keeps the key and params.
   */
  readonly t: Translate;
  /**
   * Dates, numbers and amounts in the actor's locale and time zone (`@koklo/kit/format`, KO-023): "3 mars 2026 à
   * 14:00", "1 234,50 €". Never `toLocaleString()` or local `Date` getters: the server's zone is not the reader's.
   */
  readonly format: Formatter;
  readonly db: KitDatabase;
  readonly call: KitCall;
  readonly emit: KitEmit;
  readonly jobs: KitJobs;
  readonly storage: KitStorage;
  readonly vault: KitVault;
  /** Read the project's spec elements, for the kinds the module declares in `entities`. */
  readonly spec: KitSpec;
  readonly mail: KitMail;
  readonly people: KitPeople;
  readonly log: KitLogger;
  /** Check runs on the project's commits (KO-1011); absent where the platform publishes none (tests, scripts). */
  readonly checks?: KitChecks;
}
