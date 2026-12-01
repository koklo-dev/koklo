import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { installAiBench, keyedWorld } from "./helpers/ai-bench.ts";
import { insertProposal, proposalApi } from "./helpers/proposals.ts";

/**
 * TK-115e : la relecture est le seul geste. Accepter un choix de stack à trancher qui porte une recommandation le
 * tranche, à l'unité comme en groupe ; un contenu corrigé (« À trancher plus tard » ou une autre option) fait foi.
 */
const bench = installAiBench({ beforeAll, afterAll, beforeEach });

const CHOICE = {
  role: "Fournisseur SMS",
  components: ["C-sms"],
  status: "open",
  recommended: "Brevo",
  options: ["Brevo", "Twilio"],
  criteria: [],
  why: "Données en UE.",
  requirements: [],
  decisions: [],
};
const NO_ADVICE = { ...CHOICE, role: "Recherche", recommended: undefined };
const CHOSEN = { ...CHOICE, role: "Base de données", status: "chosen", choice: "Twilio" };

async function scene() {
  const b = bench();
  const { world } = await keyedWorld(b);
  let launchId: string | undefined;
  const add = async (payload: object, position: number) => {
    const created = await insertProposal(b.database, world, {
      kind: "stack",
      deliverable: "technical",
      zone: "Stack",
      payload,
      position,
      ...(launchId === undefined ? {} : { launchId }),
    });
    launchId = created.launchId;
    return created;
  };
  const stored = async (id: string) =>
    (
      await b.database.query<{ status: string; payload: Record<string, unknown> }>(
        "SELECT status, payload FROM agent_proposals WHERE id = $1",
        [id],
      )
    )[0];
  return { b, world, add, stored, api: proposalApi(b.app, world.actors.dev) };
}

describe("accepter un choix de stack (TK-115e)", () => {
  it("à trancher avec recommandation : choisi, l'option recommandée retenue, journal non « edited »", async () => {
    const s = await scene();
    const { id } = await s.add(CHOICE, 0);
    const res = await s.api.decide(s.world.projectId, id, "accept");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.content).toEqual({ ...CHOICE, status: "chosen", choice: "Brevo" });
    expect((await s.stored(id))?.payload).toEqual({ ...CHOICE, status: "chosen", choice: "Brevo" });
    const [journal] = await s.b.database.query<{ edited: boolean }>(
      "SELECT edited FROM agent_proposal_decisions WHERE proposal_id = $1",
      [id],
    );
    expect(journal?.edited).toBe(false);
  });

  it("contenu corrigé « à trancher » : le choix reste ouvert", async () => {
    const s = await scene();
    const { id } = await s.add(CHOICE, 0);
    const res = await s.api.decide(s.world.projectId, id, "accept", { edited: CHOICE });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.content).toEqual(CHOICE);
  });

  it("sans recommandation, déjà choisi, ou rejeté : contenu inchangé", async () => {
    const s = await scene();
    const bare = await s.add(NO_ADVICE, 0);
    const chosen = await s.add(CHOSEN, 1);
    const rejected = await s.add(CHOICE, 2);
    await s.api.decide(s.world.projectId, bare.id, "accept");
    await s.api.decide(s.world.projectId, chosen.id, "accept");
    await s.api.decide(s.world.projectId, rejected.id, "reject");
    expect((await s.stored(bare.id))?.payload).toMatchObject({ status: "open" });
    expect((await s.stored(bare.id))?.payload).not.toHaveProperty("choice");
    expect((await s.stored(chosen.id))?.payload).toMatchObject({ choice: "Twilio" });
    expect((await s.stored(rejected.id))?.payload).toEqual(CHOICE);
  });

  it("« Accepter les N restantes » : chaque choix recommandé est tranché, les autres restent tels quels", async () => {
    const s = await scene();
    const advised = await s.add(CHOICE, 0);
    const bare = await s.add(NO_ADVICE, 1);
    const chosen = await s.add(CHOSEN, 2);
    const res = await s.api.decideMany(s.world.projectId, {
      launchId: advised.launchId,
      group: "all",
      expectedPending: 3,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toEqual({ decided: 3 });
    expect((await s.stored(advised.id))?.payload).toMatchObject({
      status: "chosen",
      choice: "Brevo",
    });
    expect((await s.stored(bare.id))?.payload).toMatchObject({ status: "open" });
    expect((await s.stored(chosen.id))?.payload).toMatchObject({ choice: "Twilio" });
    expect((await s.stored(bare.id))?.status).toBe("accepted");
  });
});
