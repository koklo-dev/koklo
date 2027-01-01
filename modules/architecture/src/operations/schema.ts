import { defineOperation, type OperationContext, z } from "@koklo/kit";
import { ARCHITECTURE_SECTIONS, COMPONENT_KIND, FLOW_KIND, GROUP_KIND } from "../deliverable.ts";
import { linksOf, unknownSteps } from "../domain/architecture.ts";

const VersionAsked = z.string().trim().max(32);

const componentOut = z.object({
  id: z.string(),
  title: z.string(),
  role: z.string(),
  technology: z.string().nullable(),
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
  const [components, flows, [groups]] = await Promise.all([
    ctx.spec.list(COMPONENT_KIND),
    ctx.spec.list(FLOW_KIND),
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
  return { components: planned(components), flows: planned(flows), layers };
}

/**
 * `architecture.schema` (KO-1310): the layers top to bottom, each with its components, the components in no layer, the
 * links between them (asynchronous or not), and what the checks found: a component with no layer, a link or a flow's
 * step to a component that does not exist.
 */
export const readSchema = defineOperation({
  id: "architecture.schema",
  summary:
    "Gives the Architecture deliverable's schema: its layers top to bottom (Utilisateurs, Applications, Services, Données et externes), each with its components (title, role, technology), the components in no layer, every link between components with its label and whether it is asynchronous, and the checks: components with no layer, links and flow steps naming a component that does not exist, for one `version` (0.1.0) or every component.",
  permission: "architecture.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), version: VersionAsked.optional() }),
  output: schemaOutput,
  async run({ input, ctx }) {
    const { components, flows, layers } = await readArchitecture(ctx, input.version);
    const keys = components.map((component) => component.key);
    const short = (component: (typeof components)[number]) => ({
      id: component.key,
      title: text(component.data.title) || component.key,
      role: text(component.data.role),
      technology: text(component.data.technology) || null,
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
