import { Invalid, z } from "@koklo/kit";

/**
 * A component, a decision and a flow of the architecture, as a person writes them (KO-1310). The files themselves are
 * `core/spec-format`'s `architecture.component` (`architecture/components/<id>.yaml`), `architecture.adr`
 * (`architecture/adr/ADR-nnn.md`, a Markdown file) and `architecture.flow` (`architecture/flows/<id>.yaml`), which the
 * codec checks whole; a module imports only the Kit, so the shapes are written again here, and the API's tests check
 * they stay the format's.
 */

/** An item's id: lower case, digits, `_` or `-` (`api`, `site_reservation`). */
export const ITEM_ID = /^[a-z0-9][a-z0-9_-]{0,62}$/;
/**
 * What a component is (board DaArchi): a person who uses the site, an application, a service, a database, a queue, or
 * something outside (a provider, an external storage), drawn dashed. Read from its layer when the file says nothing.
 */
export const COMPONENT_KINDS = ["person", "app", "service", "store", "queue", "ext"] as const;
export type ComponentKind = (typeof COMPONENT_KINDS)[number];

/** A feature's id (`F-004`). */
const FEATURE_ID = /^F-\d{3,}$/;

/** A decision's id: `ADR-001`. */
export const ADR_ID = /^ADR-\d{3,}$/;
/** Where a decision stands: proposed, accepted, or replaced by a later one. */
export const ADR_STATUSES = ["proposed", "accepted", "superseded"] as const;
export type AdrStatus = (typeof ADR_STATUSES)[number];

/**
 * The layers of the schema, top to bottom, as Koklo proposes them and the seed writes them: the Composants section's
 * groups (`architecture/groups.yaml`, section `components`). A team may rename or add one; a component in none is
 * flagged.
 */
export const LAYERS = [
  { id: "utilisateurs", title: "Utilisateurs", description: "Qui se sert du site" },
  { id: "applications", title: "Applications", description: "Ce que l’on ouvre" },
  { id: "services", title: "Services", description: "Ce qui travaille derrière" },
  {
    id: "donnees",
    title: "Données et services externes",
    description: "Où tout est rangé, et ce qui vient d’ailleurs",
  },
] as const;

const oneLine = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim());
const label = (max: number) => oneLine(max).pipe(z.string().min(1));
/** An optional line: an empty one is left out, so the file holds only what was written. */
const optionalLine = (max: number) =>
  oneLine(max)
    .optional()
    .transform((value) => (value ? value : undefined));
/** Paragraphs (a decision's context): line breaks kept, the other control characters dropped. */
const prose = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) =>
      value
        .replace(/\r\n?/g, "\n")
        .replace(/[^\P{Cc}\n\t]+/gu, "")
        .trim(),
    );

/** Keys whose value is undefined are left out, so the file holds only what was written. */
const compact = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

const ComponentRef = z.string().trim().regex(ITEM_ID);
/** An optional list: an empty one is left out, so the file holds only what was written. */
const optionalList = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .optional()
    .transform((list) => (list && list.length > 0 ? list : undefined));

/** A link from a component to another: what it does (`Lit et écrit`), asynchronous when nobody waits (drawn dotted). */
const LinkInput = z
  .object({
    to: ComponentRef,
    label: optionalLine(120),
    async: z.boolean().optional(),
  })
  .transform((link) => compact({ ...link, async: link.async ? true : undefined }));

/**
 * A component: its name (`API`), its role in one line, the technology it is built with (the stack's choice, such as
 * `Hono + oRPC`) and its links to the other components.
 */
export const ComponentInput = z
  .object({
    title: label(120),
    kind: z.enum(COMPONENT_KINDS).optional(),
    role: oneLine(500).default(""),
    technology: optionalLine(120),
    owns: optionalList(ComponentRef, 200),
    serves: optionalList(z.string().trim().regex(FEATURE_ID), 200),
    links: z.array(LinkInput).max(50).default([]),
  })
  .transform(compact);
export type ComponentData = z.output<typeof ComponentInput>;

/** A decision (ADR): its title, where it stands, then its context, the decision and its consequences, in paragraphs. */
export const AdrInput = z
  .object({
    title: label(200),
    status: z.enum(ADR_STATUSES).default("proposed"),
    context: prose(20_000).default(""),
    decision: prose(20_000).default(""),
    consequences: prose(20_000).default(""),
    alternatives: optionalList(
      z.object({ option: label(200), reason: oneLine(500).default("") }),
      20,
    ),
    plain: optionalLine(1000),
    components: optionalList(ComponentRef, 50),
  })
  .transform(compact);
export type AdrData = z.output<typeof AdrInput>;

/** A step of a flow: from one component to another, what passes (`POST /rendez-vous`), asynchronous or not. */
const StepInput = z
  .object({
    from: ComponentRef,
    to: ComponentRef,
    label: label(200),
    async: z.boolean().optional(),
    /** An answer going back, drawn dashed. */
    reply: z.boolean().optional(),
    /** The case it belongs to (`Paiement réussi`): the steps of one case are framed together. */
    branch: optionalLine(120),
  })
  .transform((step) =>
    compact({
      ...step,
      async: step.async ? true : undefined,
      reply: step.reply ? true : undefined,
    }),
  );

/** A flow: its title (`Réserver un créneau avec acompte`), one line of description, its steps in order. */
export const FlowInput = z
  .object({
    title: label(120),
    description: oneLine(500).default(""),
    steps: z.array(StepInput).max(100).default([]),
  })
  .transform(compact);
export type FlowData = z.output<typeof FlowInput>;

interface Link {
  readonly to: string;
  readonly label?: string;
  readonly async?: boolean;
}
interface Step {
  readonly from: string;
  readonly to: string;
  readonly label: string;
  readonly async?: boolean;
  readonly reply?: boolean;
  readonly branch?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** A component's links, whatever the file held. */
export const linksOf = (data: Readonly<Record<string, unknown>>): Link[] =>
  (Array.isArray(data.links) ? data.links : []).filter(
    (link): link is Link => isRecord(link) && typeof link.to === "string",
  );

/** A flow's steps, whatever the file held. */
export const stepsOf = (data: Readonly<Record<string, unknown>>): Step[] =>
  (Array.isArray(data.steps) ? data.steps : []).filter(
    (step): step is Step =>
      isRecord(step) && typeof step.from === "string" && typeof step.to === "string",
  );

/** The first link to a component that does not exist (`stripe`), or null. */
export function unknownLink(
  data: Readonly<Record<string, unknown>>,
  components: readonly string[],
): string | null {
  return linksOf(data).find((link) => !components.includes(link.to))?.to ?? null;
}

/** The steps (1, 2…) whose `from` or `to` names a component that does not exist, with that component. */
export function unknownSteps(
  data: Readonly<Record<string, unknown>>,
  components: readonly string[],
): { step: number; component: string }[] {
  return stepsOf(data).flatMap((step, index) =>
    [step.from, step.to]
      .filter(
        (component, rank, both) =>
          !components.includes(component) && both.indexOf(component) === rank,
      )
      .map((component) => ({ step: index + 1, component })),
  );
}

/** Refuses a link to a component that does not exist (`architecture.error.unknownLink`). */
export function checkLinks(
  data: Readonly<Record<string, unknown>>,
  components: readonly string[],
): void {
  const missing = unknownLink(data, components);
  if (missing === null) return;
  throw new Invalid({
    key: "architecture.error.unknownLink",
    params: { component: missing },
    message: `A link goes to the component ${missing}, which does not exist`,
  });
}

/** Refuses a flow whose step names a component that does not exist (`architecture.error.unknownStep`). */
export function checkSteps(
  data: Readonly<Record<string, unknown>>,
  components: readonly string[],
): void {
  const [issue] = unknownSteps(data, components);
  if (!issue) return;
  throw new Invalid({
    key: "architecture.error.unknownStep",
    params: issue,
    message: `The step ${issue.step} names the component ${issue.component}, which does not exist`,
  });
}

/** The next decision's id, after every one used (deleted ones included): `ADR-005`. */
export function nextAdrId(used: readonly string[]): string {
  const highest = used.reduce((max, id) => {
    const number = ADR_ID.test(id) ? Number(id.slice(4)) : 0;
    return Math.max(max, number);
  }, 0);
  return `ADR-${String(highest + 1).padStart(3, "0")}`;
}

/** A decision's key: the `ADR-nnn` given (the Kit refuses it when it is taken), else the next one. */
export function adrKey(data: Readonly<Record<string, unknown>>, used: readonly string[]): string {
  const given = typeof data.id === "string" ? data.id : "";
  return ADR_ID.test(given) ? given : nextAdrId(used);
}

/** What a component is: the file's `kind`, else a person in the first layer (`utilisateurs`) and a service elsewhere. */
export function kindOf(
  data: Readonly<Record<string, unknown>>,
  layer: string | null,
): ComponentKind {
  const kind = data.kind;
  if (typeof kind === "string" && (COMPONENT_KINDS as readonly string[]).includes(kind)) {
    return kind as ComponentKind;
  }
  return layer === "utilisateurs" ? "person" : "service";
}

/** A list of strings of a file, whatever it held. */
export const stringsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

/** A decision's options set aside, whatever the file held. */
export const alternativesOf = (data: Readonly<Record<string, unknown>>) =>
  (Array.isArray(data.alternatives) ? data.alternatives : []).flatMap((item) =>
    isRecord(item) && typeof item.option === "string"
      ? [{ option: item.option, reason: typeof item.reason === "string" ? item.reason : "" }]
      : [],
  );
