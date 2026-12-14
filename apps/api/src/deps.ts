import type { Role } from "@koklo/contract";
import type { Database } from "@koklo/db";
import type { LlmProvider } from "@koklo/domain";
import type { TokenCipher } from "@koklo/github";
import type { CodecRegistry } from "@koklo/sync";
import type { EventHub } from "./event-hub.ts";
import type { GithubAccess } from "./github-app.ts";
import type { PrivacyQueue } from "./privacy/jobs.ts";

export type Actor = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly image: string | null;
  /** Organisation active et rôle qu'on y tient ; `null` : aucune organisation (premier compte). */
  readonly organizationId: string | null;
  readonly role: Role | null;
};

export type ApiDeps = {
  readonly db: Database;
  readonly codecs: CodecRegistry;
  readonly hub: EventHub;
  /** Demande une synchronisation du projet ; `immediate` saute le délai de regroupement. */
  readonly requestSync: (projectId: string, options?: { immediate?: boolean }) => Promise<boolean>;
  readonly webhookSecret: string | undefined;
  /** Identité de la requête (session Better Auth en production, faux résolveur dans les tests). */
  readonly actorOf: (request: Request) => Promise<Actor | undefined>;
  /** Chiffrement des clés d'IA ; `null` sans `KOKLO_ENCRYPTION_KEY`. */
  readonly cipher: TokenCipher | null;
  readonly gitMode: "github" | "local";
  /** Application GitHub ; `undefined` si elle n'est pas configurée. */
  readonly github: GithubAccess | undefined;
  /**
   * The simulated AI in development (`KOKLO_LLM=fake`, recorded answers, KO-016). Absent otherwise: AI features go
   * through the organization's keys and the provider router.
   */
  readonly llm?: LlmProvider;
  /**
   * Where GDPR requests go to be prepared (KO-027): pg-boss in the API, a list in tests. Absent, the privacy
   * operations refuse to take a request nobody would prepare.
   */
  readonly privacyQueue?: PrivacyQueue;
};
