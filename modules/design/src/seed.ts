import { defineSeed, type SeedArgs } from "@koklo/kit";
import { designChangeRequests } from "./db/tables.ts";
import {
  finAcceptedSystem,
  finDesignAcceptedEntities,
  finDesignCharteEntities,
  finDesignEntities,
  finDesignFicheEntities,
  finDesignFrozenEntities,
  finDesignListeEntities,
  finDesignPropositionEntities,
  finDesignVersionEntities,
  finEmailsChange,
  finFrozenAt,
} from "./demo/fin-design.ts";
import { SCREEN_KIND } from "./domain/spec.ts";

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
 * cliente" set aside by Léa, the list to validate. `design-ecrans` reproduces boards FinDesignEcrans and
 * FinDesignParcours (KO-708): board FinDesign's Design with v0.1.0 being framed and v0.2.0 opened, its 14 screens
 * planned for v0.1.0 and S-15 for v0.2.0. `design-v2` reproduces board FinDesignV2: v0.1.0 being built, its screens
 * validated, S-14 changed for v0.2.0 and S-15 new there, v0.3.0 opened. `design-fiche` reproduces board FinDesignFiche
 * (KO-709): board FinDesignParcours's Design, the charte Marie validated, S-04 with her and its sheet filled (its
 * features' criteria come from the Functional spec, which no seed fills: the sheet then names them without a count).
 * `design-marie-ecrans` is the same Design as Marie reads it (board FinMarieEcrans, KO-710): `Les écrans` in her "Votre
 * projet", by journey. `design-frozen` reproduces board FinDesignFige (KO-711): board FinDesign's Design, its 14 screens
 * validated by Marie, frozen for v0.1.0 on 6 Feb., then v0.1.0 signed and being built. The default state holds no
 * Design, as a new
 * project's: the empty state.
 */
/**
 * Board FinDesign's Design with v0.1.0 being framed and v0.2.0 opened: 14 screens for v0.1.0, S-15 for v0.2.0;
 * `validated`, screens the client validated beyond the board's three.
 */
async function screensByVersion(
  { world, spec }: SeedArgs,
  validated: readonly string[] = [],
): Promise<void> {
  if (!spec?.version) return;
  await spec.version("0.1.0", "framing");
  await spec.version("0.2.0", "ideas");
  for (const entity of finDesignVersionEntities(world.people.marie.id, { validated })) {
    await spec.create(entity.kind, entity.data, entity.plannedFor);
  }
}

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
      name: "design-ecrans",
      summary:
        "The screens of boards FinDesignEcrans and FinDesignParcours: v0.1.0 being framed with its 14 screens in 3 journeys, S-15 planned for v0.2.0.",
      run: (args) => screensByVersion(args),
    },
    {
      name: "design-marie-ecran-valide",
      summary:
        "Marie's screens of board FinMarieEcranValide: those of board FinMarieEcrans, S-04 validated by her too.",
      run: (args) => screensByVersion(args, ["S-04"]),
    },
    {
      name: "design-marie-ecrans",
      summary:
        "Marie's screens of board FinMarieEcrans: the list validated by the team, v0.1.0's 14 screens by journey, 3 validated and S-04 waiting for her.",
      run: screensByVersion,
    },
    {
      name: "design-fiche",
      summary:
        "S-04's sheet of board FinDesignFiche: Chez Marie, its components, 9 texts, states, data and per-support notes, the mockup not drawn yet.",
      async run({ world, spec }) {
        if (!spec?.version) return;
        const { marie, lea, awa } = world.people;
        await spec.version("0.1.0", "framing");
        await spec.version("0.2.0", "ideas");
        for (const entity of finDesignFicheEntities(marie.id, lea.id, awa.id)) {
          await spec.create(entity.kind, entity.data, entity.plannedFor);
        }
      },
    },
    {
      name: "design-v2",
      summary:
        "The screens of board FinDesignV2: v0.1.0 being built, its screens validated, S-14 changed for v0.2.0 and S-15 new there.",
      async run({ world, spec }) {
        if (!spec?.version || !spec.evolve) return;
        const marie = world.people.marie.id;
        await spec.version("0.1.0", "framing");
        await spec.version("0.2.0", "framing");
        await spec.version("0.3.0", "ideas");
        for (const entity of finDesignVersionEntities(marie, { built: true })) {
          await spec.create(entity.kind, entity.data, entity.plannedFor);
        }
        await spec.evolve(SCREEN_KIND, "S-14", "0.2.0", finEmailsChange(marie));
        // Marie signed v0.1.0: it is being built.
        await spec.version("0.1.0", "construction");
      },
    },
    {
      name: "design-frozen",
      summary:
        "The Design of board FinDesignFige: its 14 screens validated by Marie, frozen for v0.1.0 on 6 Feb., v0.1.0 being built.",
      async run({ world, spec }) {
        if (!spec?.version || !spec.deliverable) return;
        await spec.version("0.1.0", "framing");
        for (const entity of finDesignFrozenEntities(world.people.marie.id)) {
          await spec.create(entity.kind, entity.data);
        }
        await spec.deliverable("0.1.0", "design", "frozen", finFrozenAt());
        // Marie signed v0.1.0 since: it is being built, its Design still frozen.
        await spec.version("0.1.0", "construction");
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
