import { defineOperation, type OperationContext, z } from "@koklo/kit";
import {
  ADR_KIND,
  ARCHITECTURE_SECTIONS,
  COMPONENT_KIND,
  FLOW_KIND,
  GROUP_KIND,
} from "../deliverable.ts";
import {
  ADR_STATUSES,
  COMPONENT_KINDS,
  kindOf,
  linksOf,
  stringsOf,
  unknownSteps,
} from "../domain/architecture.ts";

const VersionAsked = z.string().trim().max(32);

const componentOut = z.object({
  id: z.string(),
  title: z.string(),
  /** What it is (a person, an application, a service, a database, something outside). */
  kind: z.enum(COMPONENT_KINDS),
  role: z.string(),
  technology: z.string().nullable(),
  /** The tables of the Data it owns. */
  owns: z.array(z.string()),
  /** The features it serves. */
  serves: z.array(z.string()),
  /** The decisions that concern it. */
  decisions: z.array(z.string()),
});

export const schemaOutput = z.object({
  /** The layers (the Composants section's groups), top to bottom, each with its components. */
  layers: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      description: z.string(),
      components: z.array(componentOut),
    }),
  ),
  /** Components in no layer (flagged). */
  ungrouped: z.array(componentOut),
  /** Every link between the components, with what it does; asynchronous links are drawn dotted. */
  links: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      label: z.string(),
      async: z.boolean(),
      /** The component it goes to exists. */
      known: z.boolean(),
    }),
  ),
  components: z.number().int().min(0),
  /** The decisions (ADR), in order, with the components each concerns. */
  decisions: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      status: z.enum(ADR_STATUSES),
      components: z.array(z.string()),
    }),
  ),
  /** The flows, in order, with the components they go through. */
  flows: z.array(
    z.object({ id: z.string(), title: z.string(), participants: z.array(z.string()) }),
  ),
  /** What the architecture's checks found (the old `rule8-architecture` of `core/spec-format`). */
  issues: z.object({
    /** Components in no layer. */
    noLayer: z.array(z.string()),
    /** Links to a component that does not exist. */
    unknownLinks: z.array(z.object({ from: z.string(), to: z.string() })),
    /** Flow steps naming a component that does not exist. */
    unknownSteps: z.array(
      z.object({ flow: z.string(), step: z.number().int().min(1), component: z.string() }),
    ),
  }),
});
export type ArchitectureSchema = z.output<typeof schemaOutput>;

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** The components and flows of a version (`0.1.0`), or every one, with the layers of the groups file. */
async function readArchitecture(ctx: OperationContext, version?: string) {
  const number = version?.replace(/^v/, "");
  const [components, flows, decisions, [groups]] = await Promise.all([
    ctx.spec.list(COMPONENT_KIND),
    ctx.spec.list(FLOW_KIND),
    ctx.spec.list(ADR_KIND),
    ctx.spec.list(GROUP_KIND),
  ]);
  const planned = <T extends { plannedFor?: string | null }>(items: readonly T[]) =>
    items.filter((item) => number === undefined || item.plannedFor === number);
  const listed = groups?.data[ARCHITECTURE_SECTIONS.components];
  const layers = (Array.isArray(listed) ? listed : []).flatMap((group) => {
    const { id, title, description } = (group ?? {}) as Record<string, unknown>;
    return typeof id === "string" && typeof title === "string"
      ? [{ id, title, description: text(description) }]
      : [];
  });
  return {
    components: planned(components),
    flows: planned(flows),
    decisions: planned(decisions),
    layers,
  };
}

/**
 * `architecture.schema` (KO-1310): the layers top to bottom, each with its components, the components in no layer, the
 * links between them (asynchronous or not), and what the checks found: a component with no layer, a link or a flow's
 * step to a component that does not exist.
 */
export const readSchema = defineOperation({
  id: "architecture.schema",
  summary:
    "Gives the Architecture deliverable's schema: its layers top to bottom (Utilisateurs, Applications, Services, Données et services externes), each with its components (title, kind, role, technology, the Data tables it owns, the features it serves, the decisions that concern it), the components in no layer, the decisions and the flows with their participants, every link between components with its label and whether it is asynchronous, and the checks: components with no layer, links and flow steps naming a component that does not exist, for one `version` (0.1.0) or every component.",
  permission: "architecture.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), version: VersionAsked.optional() }),
  output: schemaOutput,
  async run({ input, ctx }) {
    const { components, flows, decisions, layers } = await readArchitecture(ctx, input.version);
    const keys = components.map((component) => component.key);
    const byKey = (a: { key: string }, b: { key: string }) =>
      a.key.localeCompare(b.key, "en", { numeric: true });
    const adrs = [...decisions].sort(byKey).map((decision) => ({
      id: decision.key,
      title: text(decision.data.title) || decision.key,
      status: (ADR_STATUSES as readonly string[]).includes(text(decision.data.status))
        ? (text(decision.data.status) as (typeof ADR_STATUSES)[number])
        : "proposed",
      components: stringsOf(decision.data.components),
    }));
    const short = (component: (typeof components)[number]) => ({
      id: component.key,
      title: text(component.data.title) || component.key,
      kind: kindOf(component.data, text(component.data.group) || null),
      role: text(component.data.role),
      technology: text(component.data.technology) || null,
      owns: stringsOf(component.data.owns),
      serves: stringsOf(component.data.serves),
      decisions: adrs
        .filter((decision) => decision.components.includes(component.key))
        .map((decision) => decision.id),
    });
    const known = new Set(layers.map((layer) => layer.id));
    const ungrouped = components.filter((component) => !known.has(text(component.data.group)));
    const links = components.flatMap((component) =>
      linksOf(component.data).map((link) => ({
        from: component.key,
        to: link.to,
        label: link.label ?? "",
        async: link.async === true,
        known: keys.includes(link.to),
      })),
    );
    return {
      layers: layers.map((layer) => ({
        ...layer,
        components: components.filter((component) => component.data.group === layer.id).map(short),
      })),
      ungrouped: ungrouped.map(short),
      links,
      components: components.length,
      decisions: adrs,
      flows: flows.map((flow) => ({
        id: flow.key,
        title: text(flow.data.title) || flow.key,
        participants: [
          ...new Set(
            (Array.isArray(flow.data.steps) ? flow.data.steps : []).flatMap((step) =>
              typeof step === "object" && step !== null
                ? stringsOf([
                    (step as Record<string, unknown>).from,
                    (step as Record<string, unknown>).to,
                  ])
                : [],
            ),
          ),
        ],
      })),
      issues: {
        noLayer: ungrouped.map((component) => component.key),
        unknownLinks: links
          .filter((link) => !link.known)
          .map((link) => ({ from: link.from, to: link.to })),
        unknownSteps: flows.flatMap((flow) =>
          unknownSteps(flow.data, keys).map((issue) => ({ flow: flow.key, ...issue })),
        ),
      },
    };
  },
});
