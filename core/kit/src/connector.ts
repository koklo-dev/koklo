import type { z } from "zod";
import type { OperationContext } from "./context.ts";
import type { AnyOperation, OperationRunArgs } from "./operation.ts";

export interface OAuth2Auth {
  readonly type: "oauth2";
  readonly authorizeUrl: string;
  readonly tokenUrl: string;
  readonly scopes: readonly string[];
  readonly pkce?: boolean;
}

export interface ApiKeyAuth {
  readonly type: "apiKey";
  /** What the person types when connecting; secret fields go to the vault, never back to a screen. */
  readonly fields: readonly {
    readonly name: string;
    readonly label: string;
    readonly secret: boolean;
  }[];
}

export interface NoAuth {
  readonly type: "none";
}

export type ConnectorAuth = OAuth2Auth | ApiKeyAuth | NoAuth;

export interface WebhookDefinition<Payload extends z.ZodType = z.ZodType> {
  /** Unique in the connector, e.g. `push`. */
  readonly id: string;
  readonly summary: string;
  readonly payload: Payload;
  /** How the platform authenticates the request before `handle` sees it. */
  readonly verify: "hmac-sha256" | "none";
  handle(args: OperationRunArgs<z.output<Payload>, OperationContext>): Promise<void>;
}

export interface ConnectorLimits {
  readonly requestsPerMinute?: number;
  readonly concurrency?: number;
  readonly retries?: number;
}

export interface ConnectorDefinition {
  /** kebab-case, e.g. `google-analytics`. */
  readonly id: string;
  readonly name: string;
  readonly auth: ConnectorAuth;
  /** Declared like a module's: `connector.read`, `connector.write`, `connector.<action>`. */
  readonly permissions: readonly string[];
  readonly operations: readonly AnyOperation[];
  readonly webhooks?: readonly WebhookDefinition[];
  readonly limits?: ConnectorLimits;
}

export interface Connector extends ConnectorDefinition {
  readonly kind: "connector";
}

export function defineConnector<const Definition extends ConnectorDefinition>(
  definition: Definition,
): Definition & { readonly kind: "connector" } {
  return Object.freeze({ ...definition, kind: "connector" as const });
}

/** Keeps the payload type of a webhook for `handle` (a plain object literal would lose it in a list). */
export function defineWebhook<Payload extends z.ZodType>(
  definition: WebhookDefinition<Payload>,
): WebhookDefinition<Payload> {
  return Object.freeze({ ...definition });
}
