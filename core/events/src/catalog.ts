import type { AnyModule, AnySubscription, z } from "@koklo/kit";

/** The events the enabled modules declare and who listens to them, read once at startup. */
export interface EventCatalog {
  /** The payload schema of a declared event, or undefined. */
  schemaOf(name: string): z.ZodType | undefined;
  subscribersOf(name: string): readonly AnySubscription[];
  readonly subscriptions: readonly AnySubscription[];
}

export function eventCatalogOf(modules: readonly AnyModule[]): EventCatalog {
  const schemas = new Map<string, z.ZodType>();
  for (const module of modules) {
    for (const [name, schema] of Object.entries(module.events ?? {})) schemas.set(name, schema);
  }
  const subscriptions = modules.flatMap((module) => module.subscriptions ?? []);
  const byEvent = new Map<string, AnySubscription[]>();
  for (const subscription of subscriptions) {
    byEvent.set(subscription.event, [...(byEvent.get(subscription.event) ?? []), subscription]);
  }
  return {
    schemaOf: (name) => schemas.get(name),
    subscribersOf: (name) => byEvent.get(name) ?? [],
    subscriptions,
  };
}

/** `idea` for `idea.published`, `idea.publish` or `idea.notify-owner`. */
export function moduleIdOf(memberId: string): string {
  return memberId.slice(0, memberId.indexOf("."));
}
