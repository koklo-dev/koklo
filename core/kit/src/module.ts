import type { z } from "zod";
import type { App } from "./app.ts";
import type { ClientValidationParticipation } from "./client-validation.ts";
import type { FramingParticipation } from "./framing.ts";
import type { AnyJob } from "./job.ts";
import type { AnyOperation } from "./operation.ts";
import type { PrivacyHandlers } from "./privacy.ts";
import type { ReviewParticipation } from "./review.ts";
import type { KitSeed } from "./seed.ts";
import type { AnySubscription } from "./subscription.ts";
import type { AnyTable } from "./table.ts";
import type { VersionChangesParticipation } from "./version-changes.ts";
import type { Widget } from "./widget.ts";

/** A spec element kind (codec) brought by the module. Its full shape arrives with the codec registry. */
export interface EntityKindRef {
  readonly kind: string;
}

export type { TableRef } from "./table.ts";

/** A step of the project an app waits for, and how its coming-up screen points to it (KO-012). */
export interface AvailabilityStep {
  /** The event that marks the step, `module.pastTense`, e.g. `idea.published`. */
  readonly event: string;
  /** Message key: what is needed first ("Il faudra d’abord cadrer l’idée."). */
  readonly need: string;
  /** Message key: when the app's stage comes, under its name in the left bar ("Après l’idée"). */
  readonly stage: string;
  /**
   * The app that unlocks the step, by its desktop key: a module id, or `module.app` for a second window. Left out
   * (with `action`) when no app does: the step is a release, and the coming-up screen has no button.
   */
  readonly unlockedBy?: string;
  /** Message key of the button that opens that app ("Ouvrir l’Idée"); needed with `unlockedBy`. */
  readonly action?: string;
}

/**
 * When the module's apps are ready to use. There are no padlocks: before that, the apps still open, on a shared
 * "coming up" screen that says what they will be for and what is needed first, with a button to the app that unlocks
 * the first step not yet done.
 */
export interface AvailableWhen {
  /** Message key: what the app will be for ("Ici, Marie et l’équipe essaient la version avant sa mise en ligne."). */
  readonly purpose: string;
  /** The steps the project goes through first, in their order. The apps are available once every event happened. */
  readonly after: readonly AvailabilityStep[];
}

export interface ModuleDefinition {
  /** kebab-case business name, e.g. `tickets`, `google-analytics`. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** The app's color, `#rrggbb`. Purple is reserved for Koklo, the agent. */
  readonly color: string;
  /** Space templates the module is made for, e.g. `["product"]`. */
  readonly spaces: readonly string[];
  /** Permissions the module declares: `module.read`, `module.write`, `module.<action>`. */
  readonly permissions: readonly string[];
  /**
   * Permissions (among `permissions`) that only the client side may hold, e.g. `idea.comment`: the client's own words.
   * The access policy takes them back from every role outside the client template, `*` included, so nobody of the
   * agency, and no agent of an agency member, can act as the client.
   */
  readonly clientOnly?: readonly string[];
  readonly operations: readonly AnyOperation[];
  readonly apps?: readonly App[];
  readonly widgets?: readonly Widget[];
  readonly entities?: readonly EntityKindRef[];
  /** Business tables, made with `defineTable`; their names start with the module id. */
  readonly tables?: readonly AnyTable[];
  /**
   * The module's migrations folder, `new URL("./src/db/migrations/", import.meta.url)` in `koklo.module.ts`.
   * Required with `tables`; `pnpm db:generate` writes it and `pnpm db:migrate` applies it.
   */
  readonly migrations?: string | URL;
  readonly jobs?: readonly AnyJob[];
  /** Events the module emits (`module.pastTense`) and their payload schema. */
  readonly events?: Readonly<Record<string, z.ZodType>>;
  /** What the module does when an event happens, in any module (the declared form of `ctx.on`). */
  readonly subscriptions?: readonly AnySubscription[];
  /** The steps of the project the module's apps wait for; they are available at once when left out. */
  readonly availableWhen?: AvailableWhen;
  /** Modules that must be enabled for this one to work. */
  readonly requires?: readonly string[];
  /**
   * What the module holds about a person and how it exports and erases it (GDPR, KO-027). Required when one of its
   * tables holds person data (`person()` columns, or columns named `user_id`, `email`, `*_user_id`, `*_email`).
   */
  readonly privacy?: PrivacyHandlers;
  /**
   * The module's deliverable takes part in the Review (KO-501): Koklo proposes, the team reviews in the Review app. The
   * Review lists the deliverables of the framing folder and asks the declared modules only for their counts.
   */
  readonly review?: ReviewParticipation;
  /**
   * The client validates the module's deliverable once a version is handed to her (KO-507): the Versions page asks the
   * declared modules how far she got.
   */
  readonly validation?: ClientValidationParticipation;
  /**
   * The module's deliverable gives its part of the changes of a version (KO-607): `versions.diff` asks the declared
   * modules what changes, element by element, from one version to another.
   */
  readonly versionChanges?: VersionChangesParticipation;
  /**
   * The module's deliverable is framed in the Framing folder (KO-1302): the folder, its freeze and the Versions page ask
   * the declared modules where their deliverable stands for a version.
   */
  readonly framing?: FramingParticipation;
  /** Demo data for `pnpm seed` and the named states that reproduce the boards, made with `defineSeed` (KO-016). */
  readonly seed?: KitSeed;
}

export type KitModule<Definition extends ModuleDefinition = ModuleDefinition> = Definition & {
  readonly kind: "module";
};

export type AnyModule = KitModule<ModuleDefinition>;

/**
 * Declares a module (`koklo.module.ts`). The literal types of the definition (ids, operations and their schemas) are
 * kept, so the platform can derive typed routes and clients from it. Validation happens at startup, for all modules
 * together, in `validateModules`.
 */
export function defineModule<const Definition extends ModuleDefinition>(
  definition: Definition,
): KitModule<Definition> {
  return Object.freeze({ ...definition, kind: "module" as const });
}
