import { defineSeed, type SeedArgs } from "@koklo/kit";
import {
  ADR_KIND,
  ARCHITECTURE_SECTIONS,
  COMPONENT_KIND,
  FLOW_KIND,
  GROUP_KIND,
  SUMMARY_KIND,
} from "./deliverable.ts";
import {
  SALON_COMPONENTS,
  SALON_DECISIONS,
  SALON_FLOWS,
  SALON_LAYERS,
  SALON_SUMMARY,
  salonFrozenAt,
} from "./demo/salon.ts";

/** A plain copy of the demo's readonly data, as the spec writes it. */
const copy = <T>(value: T): Record<string, unknown> => JSON.parse(JSON.stringify(value));

/** The salon's layers, components, decisions and flows, planned for v0.1.0. */
async function salon(spec: NonNullable<SeedArgs["spec"]>): Promise<void> {
  await spec.create(GROUP_KIND, {
    [ARCHITECTURE_SECTIONS.components]: SALON_LAYERS.map((layer) => ({ ...layer })),
  });
  for (const component of SALON_COMPONENTS)
    await spec.create(COMPONENT_KIND, copy(component), "0.1.0");
  for (const decision of SALON_DECISIONS) await spec.create(ADR_KIND, copy(decision), "0.1.0");
  for (const flow of SALON_FLOWS) await spec.create(FLOW_KIND, copy(flow), "0.1.0");
}

/**
 * The Architecture module's demo data (KO-1310). `architecture-salon` is the salon's architecture being framed: v0.1.0
 * in framing, 3 people and 8 components in 4 layers, 4 decisions and 3 flows written by the team, to edit.
 * `architecture-fige` is the same architecture frozen for v0.1.0 on 6 Feb. with Koklo's summary for the client, then
 * v0.1.0 signed and being built. Boards DaArchi* draw them. The default state holds no architecture, as a new
 * project's.
 */
export const architectureSeed = defineSeed({
  states: [
    {
      name: "architecture-salon",
      summary:
        "The salon's architecture being framed: 3 people and 8 components in 4 layers, 4 decisions and 3 flows for v0.1.0.",
      async run({ spec }) {
        if (!spec?.version) return;
        await spec.version("0.1.0", "framing");
        await salon(spec);
      },
    },
    {
      name: "architecture-fige",
      summary:
        "The salon's 11 components, 4 decisions and 3 flows, frozen for v0.1.0 on 6 Feb. with the client's summary, v0.1.0 being built.",
      async run({ spec }) {
        if (!spec?.version || !spec.deliverable) return;
        await spec.version("0.1.0", "framing");
        await salon(spec);
        await spec.deliverable("0.1.0", "architecture", "frozen", salonFrozenAt());
        // Koklo wrote the client's summary once the architecture was frozen.
        await spec.create(SUMMARY_KIND, {
          lead: SALON_SUMMARY.lead,
          points: SALON_SUMMARY.points.map((point) => ({ ...point })),
          writtenBy: "koklo",
          at: salonFrozenAt(),
        });
        await spec.version("0.1.0", "construction");
      },
    },
  ],
});
