import type { z } from "zod";
import type { App } from "./app.ts";
import type { AnyJob } from "./job.ts";
import type { AnyOperation } from "./operation.ts";
import type { KitSeed } from "./seed.ts";
import type { AnySubscription } from "./subscription.ts";
import type { AnyTable } from "./table.ts";
import type { Widget } from "./widget.ts";

/** A spec element kind (codec) brought by the module. Its full shape arrives with the codec registry. */
export interface EntityKindRef {
  readonly kind: string;
}

export type { TableRef } from "./table.ts";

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
  /** Modules that must be enabled for this one to work. */
  readonly requires?: readonly string[];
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
