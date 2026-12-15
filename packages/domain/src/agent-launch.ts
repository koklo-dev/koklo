/**
 * Agent runs and proposals (TK-99a, B314): the worker's pg-boss queue, closed vocabulary and
 * caps shared by the API (which drops `{ launchId }` alone) and the worker (which generates). Pure, without I/O.
 */

/** The worker's pg-boss queue; the API drops `{ launchId }` alone in it, never a text or a secret. */
export const AGENT_PROPOSE_QUEUE = "agent-propose";

/** Singleton key: a single run at a time per launch. */
export const agentProposeSingletonKey = (launchId: string): string => launchId;

/** The seven deliverables of the spec, in writing order (handover 21 §0). */
export const DELIVERABLES = [
  "functional",
  "data",
  "architecture",
  "technical",
  "security",
  "design",
  "quality",
] as const;
export type Deliverable = (typeof DELIVERABLES)[number];

/** Launch modes of the Functional deliverable. */
export const FUNCTIONAL_MODES = ["complete", "criteria", "update", "all"] as const;
export type FunctionalMode = (typeof FUNCTIONAL_MODES)[number];

/** Launch modes of Security (TK-117, B806). */
export const SECURITY_MODES = ["threats", "classify", "asvs", "summary"] as const;
export type SecurityMode = (typeof SECURITY_MODES)[number];

export const AGENT_LAUNCH_STATUSES = ["queued", "running", "done", "failed", "canceled"] as const;
export type AgentLaunchStatus = (typeof AGENT_LAUNCH_STATUSES)[number];

export const AGENT_PROPOSAL_KINDS = [
  "feature",
  "criteria",
  "rule",
  "role",
  "flow",
  "table",
  "relations",
  "fixtures",
  /** Architecture (TK-111): component, technical flow, decision and document section. */
  "component",
  "archflow",
  "adr",
  "doc_section",
  /** Technical (TK-115): stack choice, API operation, requirement and environment. */
  "stack",
  "op",
  "nfr",
  "env",
  /** Security (TK-117): threat, sensitive data, right, ASVS requirement and client summary. */
  "threat",
  "sensitive",
  "right",
  "asvs",
  "summary",
] as const;
export type AgentProposalKind = (typeof AGENT_PROPOSAL_KINDS)[number];

export const AGENT_PROPOSAL_STATUSES = ["pending", "accepted", "rejected"] as const;
export type AgentProposalStatus = (typeof AGENT_PROPOSAL_STATUSES)[number];

/**
 * Caps of a launch: zones, proposals per zone and per launch, free instruction. TK-114b: chained segments of the
 * same launch (B617), `owns`/`serves` links of a component (B615), batches and calls of the coverage pass (B616).
 * TK-114d: roles without an application per batch (B653), flows taken over per launch (B655).
 */
export const AGENT_PROPOSE_LIMITS = {
  zones: 12,
  perZone: 25,
  perLaunch: 500,
  instruction: 500,
  segments: 8,
  links: 200,
  coverage: { features: 15, flows: 5, components: 10, calls: 30, roles: 5, reprises: 60 },
} as const;

/** Closed reason of a dropped zone (B618): never the provider's text. */
export const LAUNCH_DISCARD_REASONS = [
  "truncated",
  "output_invalid",
  "prompt_rejected",
  "refused",
] as const;
export type LaunchDiscardReason = (typeof LAUNCH_DISCARD_REASONS)[number];

/** Stop reason of a launch (B618): `completed` and `cap` end `done`, `deadline` ends `failed` (`timeout`). */
export const LAUNCH_STOP_REASONS = ["completed", "cap", "deadline", "cancelled"] as const;
export type LaunchStopReason = (typeof LAUNCH_STOP_REASONS)[number];

/** What the agent reads for each deliverable ("L'agent lit"): nothing else is ever sent to the model. */
export const AGENT_READS = {
  functional: ["idea.frozen", "idea.synthesis", "idea.risks", "functional.current"],
  /** Data (TK-107, B387): the indexed Features deliverable and the current model; neither idea folder nor frozen version. */
  data: [
    "functional.features",
    "functional.rules",
    "functional.roles",
    "functional.flows",
    "data.current",
  ],
  /** Architecture (TK-111, B512): the Features deliverable, the tables, the current architecture and the known requirements (read tolerantly). */
  architecture: [
    "functional.features",
    "functional.rules",
    "functional.roles",
    "functional.flows",
    "data.tables",
    "architecture.current",
    "nfr.known",
  ],
  /** Technical (TK-115): the Features deliverable, the tables, the architecture, the known requirements and the current technical specification. */
  technical: [
    "functional.features",
    "functional.rules",
    "functional.roles",
    "functional.flows",
    "data.tables",
    "architecture.current",
    "nfr.known",
    "technical.current",
  ],
  /** Security (TK-117): features, roles, tables, technical specification and current Security. */
  security: [
    "functional.features",
    "functional.roles",
    "data.tables",
    "technical.current",
    "security.current",
  ],
} as const;

/** A `running` launch without a signal for more than 5 minutes is lost: its lock is taken back. */
export const AGENT_LAUNCH_STALE_MS = 5 * 60_000;

/** End of launch without a read of the list for more than 30 seconds: the user has left. */
export const PROPOSAL_NOTIFY_AFTER_MS = 30_000;

/** One update of `lastSeenAt` at most every 10 seconds. */
export const LAST_SEEN_THROTTLE_MS = 10_000;

export const isActiveLaunch = (status: AgentLaunchStatus): boolean =>
  status === "queued" || status === "running";

export const isStaleLaunch = (status: AgentLaunchStatus, heartbeatAt: Date, now: Date): boolean =>
  status === "running" && now.getTime() - heartbeatAt.getTime() > AGENT_LAUNCH_STALE_MS;
