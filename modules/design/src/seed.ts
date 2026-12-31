import { defineSeed } from "@koklo/kit";
import { finDesignEntities } from "./demo/fin-design.ts";

/**
 * The Design's demo data (KO-701). `design-overview` reproduces board FinDesign: Marie validated the design system on
 * 3 Feb. and the list of 14 screens on 4 Feb.; 3 screens are validated, S-04 is with her and S-05 is to review. The
 * default state holds no Design, as a new project's: the empty state.
 */
export const designSeed = defineSeed({
  states: [
    {
      name: "design-overview",
      summary:
        "The Design of board FinDesign: its system and list validated by Marie, 3 screens validated on 14.",
      async run({ world, spec }) {
        if (!spec) return;
        for (const entity of finDesignEntities(world.people.marie.id)) {
          await spec.create(entity.kind, entity.data);
        }
      },
    },
  ],
});
