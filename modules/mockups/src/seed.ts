import { defineSeed, type SeedArgs } from "@koklo/kit";
import { mockupsComments, mockupsDrawings } from "./db/tables.ts";
import {
  S04_ANSWER,
  S04_DESKTOP,
  S04_MOCKUP,
  S04_PHONE,
  S04_WORD,
  S05_CHECK,
  S05_DESKTOP,
  S05_MOCKUP,
  S05_PHONE,
} from "./demo/fin-mockups.ts";
import { sanitizeDocument } from "./domain/sanitize.ts";
import { DOCUMENT_KIND, MOCKUP_KIND } from "./domain/spec.ts";

/** A sample document as `saveMockup` stores it: sanitized. */
const stored = (html: string) => {
  const result = sanitizeDocument(html);
  if (!result.ok) throw new Error("The sample mockup is above 512 KB.");
  return result.html;
};

/**
 * The agent token Léa's drawing session waits for (board FinMaquettesEnCours): the seed writes the session, not the
 * token, so the card reads the name kept on the session, as for a token revoked since.
 */
const LEA_AGENT_ID = "6b1f4c2e-8d3a-4e5b-9c7d-2a1b3c4d5e6f";

/** S-04 with Marie (board FinMarieEcran), version 3, on the phone and the desktop. */
async function s04WithMarie(
  spec: NonNullable<SeedArgs["spec"]>,
  lea: string,
  validated?: { by: string; at: string },
): Promise<void> {
  await spec.create(MOCKUP_KIND, {
    ...S04_MOCKUP,
    supports: [...S04_MOCKUP.supports],
    pushedBy: lea,
    // Sent yesterday; a week ago when she validated it since.
    at: new Date(Date.now() - (validated ? 7 : 1) * 24 * 60 * 60_000).toISOString(),
    ...(validated
      ? {
          validated: {
            ...validated,
            revision: S04_MOCKUP.revision,
            supports: ["phone", "desktop"],
          },
        }
      : {}),
  });
  for (const [support, html] of [
    ["phone", S04_PHONE],
    ["desktop", S04_DESKTOP],
  ] as const) {
    await spec.create(DOCUMENT_KIND, { screen: "S-04", support, html: stored(html) });
  }
}

/**
 * The Mockups module's demo data (KO-802). `mockups-relire` reproduces boards FinMaquettes and FinMaquettesOrdinateur:
 * board FinDesign's Design (`design-overview`) and S-05 "Vos coordonnées" drawn by Claude Code on Léa's machine, version
 * 2, on the phone and the desktop, to review. `mockups-marie-ecran` reproduces board FinMarieEcran (KO-808): Marie's
 * screens of board FinMarieEcrans and S-04 "Choix du créneau", version 3, on the phone and the desktop, waiting for her.
 * `mockups-avis` reproduces board FinMaquettesAvis (KO-809): the same S-04, Marie's word pinned yesterday on its button
 * and Léa's answer this morning. `mockups-en-cours` reproduces board FinMaquettesEnCours (KO-811): board FinDesign's
 * Design and Claude Code drawing S-05 on Léa's machine, three steps done. `mockups-marie-valide` reproduces board
 * FinMarieEcranValide (KO-811): S-04 as Marie validated it, on the computer and the phone, six days ago.
 */
export const mockupsSeed = defineSeed({
  states: [
    {
      name: "mockups-relire",
      summary:
        "Board FinMaquettes: the Design of board FinDesign and S-05 drawn by Claude Code on phone and desktop, version 2, to review.",
      extends: "design-overview",
      async run({ world, spec }) {
        if (!spec) return;
        await spec.create(MOCKUP_KIND, {
          ...S05_MOCKUP,
          supports: [...S05_MOCKUP.supports],
          pushedBy: world.people.lea.id,
          at: new Date(Date.now() - 4 * 60_000).toISOString(),
          // Koklo's check as the save stored it (KO-803): three lines passed, the message not drawn.
          check: S05_CHECK,
        });
        await spec.create(DOCUMENT_KIND, {
          screen: "S-05",
          support: "phone",
          html: stored(S05_PHONE),
        });
        await spec.create(DOCUMENT_KIND, {
          screen: "S-05",
          support: "desktop",
          html: stored(S05_DESKTOP),
        });
      },
    },
    {
      name: "mockups-marie-ecran",
      summary:
        "Board FinMarieEcran: Marie's screens of board FinMarieEcrans and S-04 drawn on phone and desktop, version 3, sent to her to validate.",
      extends: "design-marie-ecrans",
      async run({ world, spec }) {
        if (!spec) return;
        await s04WithMarie(spec, world.people.lea.id);
      },
    },
    {
      name: "mockups-marie-valide",
      summary:
        "Board FinMarieEcranValide: S-04, version 3, validated by Marie six days ago on the computer and the phone.",
      extends: "design-marie-ecran-valide",
      async run({ world, spec }) {
        if (!spec) return;
        await s04WithMarie(spec, world.people.lea.id, {
          by: world.people.marie.id,
          at: new Date(Date.now() - 6 * 24 * 60 * 60_000).toISOString(),
        });
      },
    },
    {
      name: "mockups-en-cours",
      summary:
        "Board FinMaquettesEnCours: the Design of board FinDesign and Claude Code drawing S-05 on Léa's machine, three steps done.",
      extends: "design-overview",
      async run({ world, db }) {
        const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
        const step = ago(1).toISOString();
        await db.insert(mockupsDrawings, {
          projectId: world.project.id,
          screen: "S-05",
          drawer: "agent",
          tokenId: LEA_AGENT_ID,
          agentName: "Claude Code · poste de Léa",
          startedBy: world.people.lea.id,
          steps: [
            { label: "A lu la charte validée", state: "done", at: step },
            { label: "A lu F-007 et 4 critères", state: "done", at: step },
            { label: "A lu les champs du livrable Données", state: "done", at: step },
            { label: "Dessine sur téléphone", state: "current", at: step },
            { label: "Puis sur ordinateur", state: "next", at: step },
          ],
          state: "running",
          startedAt: ago(3),
        });
      },
    },
    {
      name: "mockups-avis",
      summary:
        "Board FinMaquettesAvis: S-04 with Marie, her word pinned yesterday on its button (point 1) and Léa's answer this morning.",
      extends: "mockups-marie-ecran",
      async run({ world, db }) {
        // She writes in the client's space, the team in the project's (as `mockups.comment` and `mockups.reply` do).
        const word = await db.unscoped().insert(mockupsComments, {
          organizationId: world.organizationId,
          spaceId: world.spaces.client,
          projectId: world.project.id,
          screen: "S-04",
          revision: S04_MOCKUP.revision,
          kind: "word",
          support: "phone",
          elementKey: "cta",
          authorId: world.people.marie.id,
          text: S04_WORD,
        });
        await db.unscoped().insert(mockupsComments, {
          organizationId: world.organizationId,
          spaceId: world.spaces.product,
          projectId: world.project.id,
          screen: "S-04",
          revision: S04_MOCKUP.revision,
          kind: "word",
          support: "phone",
          authorId: world.people.lea.id,
          text: S04_ANSWER,
          parentId: word.id,
        });
      },
    },
  ],
});
