import { runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { acceptanceCampaigns, acceptanceProposals, acceptanceTrials } from "../src/db/tables.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { readProposal } from "../src/operations/read-proposal.ts";
import { contextOf, PROJECT, runDoor } from "./fake.ts";

const koklo = (trials: unknown[]) => async () => ({
  status: "draft" as const,
  output: { trials },
  depth: "essential" as const,
  notices: [],
});

describe("acceptance.proposeCampaign (KO-1002)", () => {
  it("proposes one scenario per criterion and the rules' trials without AI, stored until opened", async () => {
    const { ctx, rows, emit, warn } = contextOf();
    const out = await runDoor(proposeCampaign, { projectId: PROJECT }, ctx);
    expect(out).toEqual({ version: "0.1.0", scenarios: 7, trials: 3, naming: "rules" });
    expect(rows(acceptanceProposals)).toEqual([
      expect.objectContaining({
        version: "0.1.0",
        scenarios: 7,
        namedBy: "rules",
        createdBy: "awa",
      }),
    ]);
    expect(rows(acceptanceTrials).map((trial) => [trial.number, trial.groupId])).toEqual([
      [1, "prestations"],
      [2, "acompte"],
      [3, "rappels"],
    ]);
    expect(emit).toHaveBeenCalledWith("acceptance.changed", {});
    expect(warn).toHaveBeenCalled();
    expect(proposeCampaign.log?.({ input: {} as never, output: out })).toEqual({
      key: "acceptance.log.proposed",
      params: { version: "0.1.0", scenarios: 7, trials: 3 },
    });
  });

  it("keeps Koklo's words where they hold, and replaces the proposal waiting", async () => {
    const { ctx, rows } = contextOf({
      agent: koklo([
        {
          group: "acompte",
          features: ["F-016"],
          title: "Payer l’acompte de 10 €",
          steps: ["Réserver", "Payer"],
          expected: ["Le paiement passe"],
          minutes: 3,
        },
      ]),
    });
    await runDoor(proposeCampaign, { projectId: PROJECT }, ctx);
    const out = await runDoor(proposeCampaign, { projectId: PROJECT }, ctx);
    expect(out.naming).toBe("koklo");
    expect(rows(acceptanceProposals)).toHaveLength(1);
    expect(rows(acceptanceProposals)[0]?.namedBy).toBe("koklo");
    expect(rows(acceptanceTrials).map((trial) => [trial.title, trial.namedBy])).toEqual([
      ["Voir les prestations", "rules"],
      ["Payer l’acompte de 10 €", "koklo"],
      ["Recevoir un rappel", "rules"],
    ]);
  });

  it("says the model failed when its answer does not hold, or when it breaks", async () => {
    const bad = contextOf({
      agent: koklo([{ group: "acompte", features: ["F-999"], title: "x", expected: ["y"] }]),
    });
    expect((await runDoor(proposeCampaign, { projectId: PROJECT }, bad.ctx)).naming).toBe("failed");
    const refused = contextOf({ agent: async () => ({ status: "refused", messageKey: "k" }) });
    expect((await runDoor(proposeCampaign, { projectId: PROJECT }, refused.ctx)).naming).toBe(
      "failed",
    );
    const broken = contextOf({ agent: () => Promise.reject(new Error("down")) });
    expect((await runDoor(proposeCampaign, { projectId: PROJECT }, broken.ctx)).naming).toBe(
      "failed",
    );
  });

  it("takes the trials Koklo's conversation or a local agent passes", async () => {
    const { ctx } = contextOf();
    const words = [
      {
        group: "rappels",
        features: ["F-020"],
        title: "Recevoir le rappel la veille",
        expected: ["Un SMS arrive"],
      },
    ];
    expect(
      (await runDoor(proposeCampaign, { projectId: PROJECT, trials: words }, ctx)).naming,
    ).toBe("koklo");
    const none = contextOf();
    expect(
      (await runDoor(proposeCampaign, { projectId: PROJECT, trials: [] }, none.ctx)).naming,
    ).toBe("rules");
  });

  it("refuses before any signature, while tickets are open, with a campaign open, and without criteria", async () => {
    const unsigned = contextOf({ versions: [{ number: "0.1.0", state: "framing" }] });
    await expect(
      runDoor(proposeCampaign, { projectId: PROJECT }, unsigned.ctx),
    ).rejects.toMatchObject({
      messageKey: "acceptance.error.noSignedVersion",
    });
    const open = contextOf({ tickets: { total: 14, done: 12 } });
    await expect(runDoor(proposeCampaign, { projectId: PROJECT }, open.ctx)).rejects.toMatchObject({
      messageKey: "acceptance.error.notBuilt",
      params: { version: "0.1.0", count: 2 },
    });
    const running = contextOf({
      seed: new Map([
        [
          acceptanceCampaigns,
          [{ id: "c1", projectId: PROJECT, version: "0.1.0", number: 1, state: "open" }],
        ],
      ]),
    });
    await expect(
      runDoor(proposeCampaign, { projectId: PROJECT }, running.ctx),
    ).rejects.toMatchObject({
      messageKey: "acceptance.error.alreadyOpen",
      params: { key: "R-1", version: "0.1.0" },
    });
    const empty = contextOf({ signed: { version: "0.1.0", groups: [] } });
    await expect(runDoor(proposeCampaign, { projectId: PROJECT }, empty.ctx)).rejects.toMatchObject(
      {
        messageKey: "acceptance.error.nothingToTry",
      },
    );
  });
});

describe("acceptance.proposal (KO-1002)", () => {
  it("gives the proposal, its trials with their groups, and what the opening form starts from", async () => {
    const { ctx } = contextOf();
    await runDoor(proposeCampaign, { projectId: PROJECT }, ctx);
    const out = await runOperation(readProposal, { projectId: PROJECT }, ctx);
    expect(out).toMatchObject({
      version: { number: "0.1.0", state: "construction" },
      built: true,
      openTickets: 0,
      openCampaign: null,
      nextKey: "R-1",
      client: "Marie",
      canManage: true,
      defaults: {
        environment: { name: "Recette", url: "https://recette.portail.fr" },
        repository: "atelier-lumiere/portail",
        commit: null,
      },
      proposal: { namedBy: "rules", scenarios: 7, groups: 3 },
    });
    expect(out.proposal?.trials[1]).toEqual({
      key: "E-02",
      number: 2,
      group: { id: "acompte", title: "Paiement de l’acompte" },
      features: ["F-016"],
      title: "Payer un acompte",
      steps: [],
      expected: ["Payer 10 €", "Reçu envoyé", "Refus de carte"],
      minutes: 3,
      state: "to_do",
      namedBy: "rules",
    });
    expect(out.groups[1]?.features).toEqual([
      { id: "F-016", title: "Payer un acompte" },
      { id: "F-017", title: "Être remboursée" },
    ]);
    // A week: today and six days later, in the project's time zone.
    const days = (Date.parse(out.defaults.endsOn) - Date.parse(out.defaults.startsOn)) / 86_400_000;
    expect(days).toBe(6);
  });

  it("types the address and the repository when nothing gives them, and reads nothing before a signature", async () => {
    const { ctx } = contextOf({ environments: "fails", project: "fails", clients: "fails" });
    const out = await runOperation(readProposal, { projectId: PROJECT }, ctx);
    expect(out.defaults.environment).toBeNull();
    expect(out.defaults.repository).toBeNull();
    expect(out.client).toBeNull();
    expect(out.proposal).toBeNull();
    const noRepo = contextOf({ project: { repoOwner: null, repoName: null }, clients: [] });
    expect(
      (await runOperation(readProposal, { projectId: PROJECT }, noRepo.ctx)).defaults.repository,
    ).toBeNull();
    const unsigned = contextOf({ versions: [] });
    const none = await runOperation(readProposal, { projectId: PROJECT }, unsigned.ctx);
    expect(none).toMatchObject({ version: null, proposal: null, groups: [], nextKey: "R-1" });
  });

  it("says a campaign already runs and the next key after the project's highest", async () => {
    const { ctx } = contextOf({
      versions: [{ number: "0.1.0", state: "acceptance" }],
      seed: new Map([
        [
          acceptanceCampaigns,
          [{ id: "c1", projectId: PROJECT, version: "0.1.0", number: 1, state: "sent" }],
        ],
      ]),
    });
    const out = await runOperation(readProposal, { projectId: PROJECT }, ctx);
    expect(out.openCampaign).toBe("R-1");
    expect(out.nextKey).toBe("R-2");
  });
});
