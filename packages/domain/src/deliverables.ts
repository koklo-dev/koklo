/**
 * Availability of the seven deliverables of the spec (TK-100, B1 and B325 i), pure rule. The ordered list of keys lives in
 * `@koklo/contract` (`DELIVERABLE_KEYS`), which the domain does not import: this graph carries the keys in the same order
 * (Security 5th), and a parity test of the API checks that both are equal.
 */
export type DeliverableKey =
  | "functional"
  | "data"
  | "architecture"
  | "technical"
  | "security"
  | "design"
  | "quality";

export type DeliverableStatus = "todo" | "pending" | "revise" | "validated";

/** Upstream of each deliverable (B1): what must be ready for it to open. */
export const DELIVERABLE_DEPENDENCIES: Readonly<Record<DeliverableKey, readonly DeliverableKey[]>> =
  {
    functional: [],
    data: ["functional"],
    architecture: ["data"],
    technical: ["architecture"],
    security: ["technical"],
    design: ["functional"],
    quality: ["technical", "security", "design"],
  };

/** Deliverables the Features deliverable alone opens as soon as it contains an entity (B77 behaviour). */
const OPENED_BY_ENTITY: readonly DeliverableKey[] = ["data", "design"];

const AFTER: Readonly<Record<DeliverableKey, string>> = {
  functional: "la première version de l'idée",
  data: "le fonctionnel",
  architecture: "les données",
  technical: "l'architecture",
  security: "le technique",
  design: "le fonctionnel",
  quality: "le technique, la sécurité et le design",
};

/** What comes before a deliverable, told to the user when it is locked ("Disponible après …"). */
export const deliverableAfterOf = (key: DeliverableKey): string => AFTER[key];

export const deliverableConditionOf = (key: DeliverableKey): string =>
  `Disponible après ${AFTER[key]}`;

export interface DeliverableFacts {
  /** An `idea-vN` version is committed. */
  ideaFrozen: boolean;
  /** The Features deliverable contains at least one indexed entity. */
  functionalHasEntity: boolean;
  /** Status of each deliverable, given by the status source (batch B: sign-off per item). */
  statuses: Readonly<Record<DeliverableKey, DeliverableStatus>>;
  /** Deliverables opened by an override (owner or admin): open, never signed off. */
  forced: readonly DeliverableKey[];
}

export interface DeliverableAvailability {
  key: DeliverableKey;
  status: DeliverableStatus;
  available: boolean;
  forced: boolean;
  /** "Disponible après …" while the deliverable is closed, `null` otherwise. */
  condition: string | null;
}

function openByRule(key: DeliverableKey, facts: DeliverableFacts): boolean {
  if (key === "functional") return facts.ideaFrozen || facts.functionalHasEntity;
  if (OPENED_BY_ENTITY.includes(key)) return facts.functionalHasEntity;
  return DELIVERABLE_DEPENDENCIES[key].every(
    (upstream) => facts.statuses[upstream] === "validated",
  );
}

/** The seven deliverables in graph order, with availability and condition; an override opens without signing off. */
export function deliverablesAvailabilityOf(facts: DeliverableFacts): DeliverableAvailability[] {
  return (Object.keys(DELIVERABLE_DEPENDENCIES) as DeliverableKey[]).map((key) => {
    const forced = facts.forced.includes(key);
    const available = forced || openByRule(key, facts);
    return {
      key,
      status: facts.statuses[key],
      available,
      forced,
      condition: available ? null : deliverableConditionOf(key),
    };
  });
}

/** Kinds of indexed entities (`spec_entities.kind`) that make up each deliverable (B325 c); the other zones have nothing indexed yet. */
export const DELIVERABLE_ENTITY_KINDS: Readonly<Record<DeliverableKey, readonly string[]>> = {
  functional: ["feature", "rule", "roles", "flow"],
  data: ["table", "relations", "fixture"],
  architecture: ["component", "archflow", "adr"],
  technical: ["stack", "endpoint", "nfr", "environments"],
  security: ["threat", "sensitive", "rights", "asvs", "security_summary"],
  design: [],
  quality: [],
};

/** Sign-off of a target with regard to its current content (same vocabulary as the client space). */
export type TargetValidation = "validated" | "to_validate" | "to_revise";

export interface DeliverableValidationFacts {
  /** The deliverable contains at least one indexed entity. */
  hasEntity: boolean;
  /** Sign-off of each item or block target of the deliverable (feature, journey, rules, roles). */
  targets: readonly TargetValidation[];
  /** Validation of the "whole deliverable" target. */
  whole: TargetValidation;
}

/**
 * Status of a deliverable from its sign-offs: "À faire" without an entity; "À revoir" if a change request
 * is still current; "Validé" when the whole deliverable, or all its targets, are signed off on the current
 * content; "À valider" otherwise.
 */
export function deliverableStatusOf(facts: DeliverableValidationFacts): DeliverableStatus {
  if (!facts.hasEntity) return "todo";
  const all = [...facts.targets, facts.whole];
  if (all.includes("to_revise")) return "revise";
  const everyTarget = facts.targets.length > 0 && facts.targets.every((t) => t === "validated");
  return facts.whole === "validated" || everyTarget ? "validated" : "pending";
}
