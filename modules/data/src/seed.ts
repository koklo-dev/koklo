import { defineSeed, type SeedArgs } from "@koklo/kit";
import { GROUP_KIND, SAMPLE_KIND, TABLE_KIND } from "./deliverable.ts";
import { SALON_DOMAINS, SALON_SAMPLES, SALON_TABLES, salonFrozenAt } from "./demo/salon.ts";

/** The salon's 4 domains, 6 tables and 3 sample sets, planned for v0.1.0. */
async function salon(spec: NonNullable<SeedArgs["spec"]>): Promise<void> {
  await spec.create(GROUP_KIND, {
    tables: SALON_DOMAINS.map((domain) => ({ ...domain })),
  });
  for (const table of SALON_TABLES) {
    await spec.create(
      TABLE_KIND,
      {
        ...table,
        fields: table.fields.map((field) => ({ ...field })),
        relations: table.relations.map((relation) => ({ ...relation })),
      },
      "0.1.0",
    );
  }
  for (const sample of SALON_SAMPLES) {
    await spec.create(SAMPLE_KIND, { ...sample, tables: [...sample.tables] }, "0.1.0");
  }
}

/**
 * The Data module's demo data (KO-1304). `data-salon` is the salon's data model being framed: v0.1.0 in framing, its 6
 * tables in 4 domains and its 3 sample sets written by the team, to edit by hand. `data-fige` reproduces boards
 * FinDonnees, FinDonneesTables, FinDonneesGroupe, FinDonneesTable and FinDonneesYaml: the same model frozen for v0.1.0
 * on 6 Feb., then v0.1.0 signed and being built. The default state holds no data model, as a new project's.
 */
export const dataSeed = defineSeed({
  states: [
    {
      name: "data-salon",
      summary:
        "The salon's data model being framed: 6 tables in 4 domains and 3 sample sets for v0.1.0, to edit by hand.",
      async run({ spec }) {
        if (!spec?.version) return;
        await spec.version("0.1.0", "framing");
        await salon(spec);
      },
    },
    {
      name: "data-fige",
      summary:
        "Boards FinDonnees*: the salon's 6 tables in 4 domains and 3 sample sets, frozen for v0.1.0 on 6 Feb., v0.1.0 being built.",
      async run({ spec }) {
        if (!spec?.version || !spec.deliverable) return;
        await spec.version("0.1.0", "framing");
        await salon(spec);
        await spec.deliverable("0.1.0", "data", "frozen", salonFrozenAt());
        await spec.version("0.1.0", "construction");
      },
    },
  ],
});
