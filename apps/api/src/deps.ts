import type { Database } from "@koklo/db";
import type { CodecRegistry } from "@koklo/sync";
import type { EventHub } from "./event-hub.ts";

export type Actor = { readonly id: string; readonly name: string; readonly email: string };

export type ApiDeps = {
  readonly db: Database;
  readonly codecs: CodecRegistry;
  readonly hub: EventHub;
  /** Demande une synchronisation du projet ; `immediate` saute le délai de regroupement. */
  readonly requestSync: (projectId: string, options?: { immediate?: boolean }) => Promise<boolean>;
  readonly webhookSecret: string | undefined;
  /** Identité de la requête. Étape 2 : session Better Auth ; en attendant, un en-tête de développement. */
  readonly actorOf: (request: Request) => Actor | undefined;
};
