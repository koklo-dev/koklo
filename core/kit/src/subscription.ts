import type { EmittedEvent, OperationContext } from "./context.ts";

/**
 * A module's reaction to an event, run by the worker (ADR 0004: modules talk through events, never by importing each
 * other). It is declared in the manifest rather than registered at runtime with `ctx.on`, so it survives restarts and
 * the worker knows every subscriber before the first event arrives.
 *
 * A failing run is retried (5 tries in all), then marked as failed; it never holds back the other subscribers of the
 * same event. `run` may therefore see the same event more than once and must be idempotent.
 */
export interface SubscriptionDefinition<Id extends string = string> {
  /** `module.name`, kebab-case after the module id, e.g. `tickets.close-on-signature`. */
  readonly id: Id;
  /** The event listened to, `module.pastTense`, declared by any installed module. */
  readonly event: string;
  /**
   * The event's module is an optional companion (Tickets hears the Acceptance's `acceptance.reservesSigned`, KO-1010):
   * without it installed the subscription simply never runs. With it installed, the event must still be declared.
   */
  readonly optional?: boolean;
  readonly summary: string;
  run(args: SubscriptionRunArgs): Promise<void>;
}

export interface SubscriptionRunArgs {
  readonly event: EmittedEvent;
  /** Acts as the platform (`system`), in the event's organization, space and project. */
  readonly ctx: OperationContext;
}

export interface Subscription<Id extends string = string> extends SubscriptionDefinition<Id> {
  readonly kind: "subscription";
}

export type AnySubscription = Subscription<string>;

export function defineSubscription<const Id extends string>(
  definition: SubscriptionDefinition<Id>,
): Subscription<Id> {
  return Object.freeze({ ...definition, kind: "subscription" as const });
}
