import { defineSeed } from "@koklo/kit";
import { designChangeRequests } from "./db/tables.ts";
import {
  finAcceptedSystem,
  finDesignAcceptedEntities,
  finDesignCharteEntities,
  finDesignEntities,
  finDesignListeEntities,
  finDesignPropositionEntities,
} from "./demo/fin-design.ts";

/**
 * The Design's demo data (KO-701). `design-overview` reproduces board FinDesign: Marie validated the design system on
 * 3 Feb. and the list of 14 screens on 4 Feb.; 3 screens are validated, S-04 is with her and S-05 is to review.
 * `design-proposition` reproduces board FinDesignProposition (KO-702): the design system Koklo proposed on 3 Feb., to
 * review. `design-accepted` reproduces board FinDesignPropositionAcceptee (KO-703): Léa accepted it, it is to send to
 * Marie. `design-sent` has Awa send it to Marie (her page "La charte" to validate, no board), and
 * `design-change-requested` adds Marie's request for a change, which the team reads on the Charte page.
 * `design-charte` reproduces board FinDesignCharte (KO-704): the same system validated by Marie on 3 Feb.; boards
 * FinDesignModifier, FinDesignModifierComposant and FinDesignModifierTypo (KO-705) edit it from there. `design-liste`
 * reproduces board FinDesignListe (KO-707): the same charte, and the 15 screens Koklo proposed on 4 Feb., "Compte
 * cliente" set aside by Léa, the list to validate. The default
 * state holds no Design, as a new project's: the empty state.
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
    {
      name: "design-proposition",
      summary:
        "The design system Koklo proposed on board FinDesignProposition, to review (Prune, Fraunces and Inter, 8 components).",
      async run({ world, spec }) {
        if (!spec) return;
        for (const entity of finDesignPropositionEntities(world.people.marie.id)) {
          await spec.create(entity.kind, entity.data);
        }
      },
    },
    {
      name: "design-accepted",
      summary:
        "The design system of board FinDesignPropositionAcceptee: Koklo's proposal accepted by Léa, to send to Marie.",
      async run({ world, spec }) {
        if (!spec) return;
        const { marie, lea } = world.people;
        for (const entity of finDesignAcceptedEntities(marie.id, lea.id)) {
          await spec.create(entity.kind, entity.data);
        }
      },
    },
    {
      name: "design-sent",
      summary:
        "The accepted design system sent by Awa to Marie, who reads it in Votre projet as La charte, to validate.",
      async run({ world, spec }) {
        if (!spec) return;
        const { marie, lea, awa } = world.people;
        for (const entity of finDesignAcceptedEntities(marie.id, lea.id, { sentBy: awa.id })) {
          await spec.create(entity.kind, entity.data);
        }
      },
    },
    {
      name: "design-charte",
      summary:
        "The charte of board FinDesignCharte: Koklo's system reviewed by Léa and validated by Marie on 3 Feb.",
      async run({ world, spec }) {
        if (!spec) return;
        const { marie, lea, awa } = world.people;
        for (const entity of finDesignCharteEntities(marie.id, lea.id, awa.id)) {
          await spec.create(entity.kind, entity.data);
        }
      },
    },
    {
      name: "design-liste",
      summary:
        "The list of board FinDesignListe: 15 screens proposed by Koklo in 3 journeys, Compte cliente set aside by Léa, to validate.",
      async run({ world, spec }) {
        if (!spec) return;
        const { marie, lea, awa } = world.people;
        for (const entity of finDesignListeEntities(marie.id, lea.id, awa.id)) {
          await spec.create(entity.kind, entity.data);
        }
      },
    },
    {
      name: "design-change-requested",
      summary:
        "Marie asked for a change on the design system sent to her: the team reads it on the Charte page.",
      extends: "design-sent",
      async run({ world, db }) {
        await db.insert(designChangeRequests, {
          spaceId: world.spaces.client,
          projectId: world.project.id,
          ...(() => {
            const system = finAcceptedSystem(world.people.lea.id, { sentBy: world.people.awa.id });
            // It answers the sending of 4 Feb.: it waits for the team.
            return { revision: system.revision, sentAt: system.sent?.at ?? "" };
          })(),
          userId: world.people.marie.id,
          text: "Le rose poudré est un peu pâle : pouvez-vous le rendre plus soutenu ?",
        });
      },
    },
  ],
});
