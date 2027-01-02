/** The campaign whose report the team sends and the client signs (KO-1009, KO-1010). */
import { runOperation } from "@koklo/kit";
import {
  acceptanceCampaigns,
  acceptanceReleaseNotes,
  acceptanceScenarios,
  acceptanceTrials,
} from "../src/db/tables.ts";
import { openCampaign } from "../src/operations/open.ts";
import { proposeCampaign } from "../src/operations/proposal.ts";
import { contextOf, type Options, PROJECT, runDoor } from "./fake.ts";

type Row = Record<string, unknown>;

/** Campaign R-1 open on a3f9c21 for v0.1.0, its trials and scenarios as the proposal made them. */
export async function withCampaign(options: Options = {}) {
  const context = contextOf({
    names: { awa: "Awa Ndiaye" },
    versions: [{ number: "0.1.0", state: "acceptance" }],
    project: { repoOwner: "atelier-lumiere", repoName: "portail" },
    clients: [
      {
        name: "Marie Lefèvre",
        email: "marie@salon.fr",
        state: "joined",
        role: "client",
        company: "Salon Lumière",
      } as never,
    ],
    ...options,
    calls: {
      "tickets.defects": () => ({
        defects: [{ key: "TK-115", returnId: "r-blocking", state: "in_progress", doneAt: null }],
      }),
      ...options.calls,
    },
  });
  await runDoor(proposeCampaign, { projectId: PROJECT }, context.ctx);
  context.call.mockImplementationOnce(async () => ({
    versions: [{ number: "0.1.0", state: "construction" }],
  }));
  context.call.mockImplementationOnce(async () => ({ tickets: { total: 14, done: 14 } }));
  await runOperation(
    openCampaign,
    {
      projectId: PROJECT,
      environment: { name: "Recette", url: "https://recette.salon-lumiere.fr", note: "" },
      repository: "atelier-lumiere/portail",
      commit: options.commit ?? "a3f9c21",
      endsOn: "2027-03-03",
    },
    context.ctx,
  );
  const campaign = context.rows(acceptanceCampaigns)[0] as Row & { id: string };
  context.emit.mockClear();
  context.notify.mockClear();
  context.send.mockClear();
  return { ...context, campaign };
}

/** Everything played and passing, the notes written: the report is ready. */
export async function readyCampaign(options: Options = {}) {
  const context = await withCampaign(options);
  for (const row of context.rows(acceptanceTrials)) Object.assign(row, { state: "works" });
  for (const row of context.rows(acceptanceScenarios)) Object.assign(row, { result: "passed" });
  await context.db.insert(acceptanceReleaseNotes, {
    projectId: PROJECT,
    campaignId: context.campaign.id,
    lines: [{ group: "acompte", text: "Un acompte de 10 € confirme le rendez-vous." }],
    later: null,
    writtenBy: "koklo",
    writtenAt: new Date(),
  } as never);
  return context;
}
