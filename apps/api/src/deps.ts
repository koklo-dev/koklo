import type { Role } from "@koklo/contract";
import type { Database } from "@koklo/db";
import type { LlmProvider, LlmProviderId } from "@koklo/domain";
import type { TokenCipher } from "@koklo/github";
import type { AiKeyCheck, AiKeyCheckInput, KokloLanguageModel } from "@koklo/llm";
import type { MailQueue } from "@koklo/mail";
import type { CodecRegistry, VersionTagJob } from "@koklo/sync";
import type { CheckQueue } from "./checks.ts";
import type { EventHub } from "./event-hub.ts";
import type { GithubAccess } from "./github-app.ts";
import type { ProposalQueue } from "./operations/functional.ts";
import type { CreationQueue } from "./operations/project-creation.ts";
import type { PrivacyQueue } from "./privacy/jobs.ts";

export type Actor = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly image: string | null;
  /** Active organization and the role held there; `null`: no organization (first account). */
  readonly organizationId: string | null;
  readonly role: Role | null;
  /** The Better Auth session the request carries (the screen's cookie). */
  readonly sessionId?: string;
};

export type ApiDeps = {
  readonly db: Database;
  readonly codecs: CodecRegistry;
  readonly hub: EventHub;
  /** Requests a synchronization of the project; `immediate` skips the batching delay. */
  readonly requestSync: (projectId: string, options?: { immediate?: boolean }) => Promise<boolean>;
  readonly webhookSecret: string | undefined;
  /** Identity of the request (Better Auth session in production, fake resolver in tests). */
  readonly actorOf: (request: Request) => Promise<Actor | undefined>;
  /** Encryption of AI keys; `null` without `KOKLO_ENCRYPTION_KEY`. */
  readonly cipher: TokenCipher | null;
  readonly gitMode: "github" | "local";
  /** GitHub App; `undefined` if it is not configured. */
  readonly github: GithubAccess | undefined;
  /**
   * The simulated AI in development (`KOKLO_LLM=fake`, recorded answers, KO-016). Absent otherwise: AI features go
   * through the organization's keys and the provider router.
   */
  readonly llm?: LlmProvider;
  /**
   * Test only: the adapter of each provider, in place of the SDK's, so a test drives the real router (keys, routing,
   * budget) without a network. Production leaves it out.
   */
  readonly providerFor?: (id: LlmProviderId) => LlmProvider;
  /** Test only: a scripted language model for Koklo's conversation, in place of the organization's provider (KO-206). */
  readonly conversationModel?: () => KokloLanguageModel;
  /**
   * How an AI key is tried before it is saved (KO-104): the provider's own API by default; tests give a fake
   * provider, the development stack with `KOKLO_LLM=fake` the simulated one.
   */
  readonly aiKeyCheck?: (input: AiKeyCheckInput) => Promise<AiKeyCheck>;
  /**
   * Where GDPR requests go to be prepared (KO-027): pg-boss in the API, a list in tests. Absent, the privacy
   * operations refuse to take a request nobody would prepare.
   */
  readonly privacyQueue?: PrivacyQueue;
  /**
   * Where emails go to be sent (KO-108): pg-boss in the API, a list in tests. The worker sends them, so a request never
   * waits for the mail server and never fails because of it.
   */
  readonly mailQueue?: MailQueue;
  /**
   * Where a new project goes to have its repository created and its spec laid down (KO-106): pg-boss in the API, a list
   * in tests. The worker does it, so no request ever waits for GitHub.
   */
  readonly creationQueue: CreationQueue;
  /**
   * Where Koklo's proposal runs go to be written by the worker (KO-405): pg-boss in the API, a list in tests. Absent,
   * `functional.propose` refuses a run nobody would write.
   */
  readonly proposalQueue?: ProposalQueue;
  /**
   * Where a signed version goes to have its tag set on the spec repository (ADR 0002): the `version-tag` job of the
   * worker (KO-606). `versions.approve` (KO-605) queues it once the signature committed; absent in tests that do not
   * look at it, the version page then says the tag is pending.
   */
  readonly tagQueue?: { send(job: VersionTagJob): Promise<void> };
  /**
   * Where check runs go to be published on a project's commits (KO-1011): the worker's `check-run` job. Absent, modules
   * publish none (`ctx.checks` is left out) and say so.
   */
  readonly checkQueue?: CheckQueue;
};
