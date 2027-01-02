/**
 * What the acceptance report holds and whether it is ready (KO-1009), read from the campaign's rows and, through their
 * operations, the project's name, its client and the defects' tickets. Shared by the report's page, its sending and the
 * overview's sidebar.
 */
import type { OperationContext, RowOf } from "@koklo/kit";
import {
  type acceptanceCampaigns,
  acceptanceReleaseNotes,
  acceptanceReports,
  acceptanceReturns,
  acceptanceScenarios,
  acceptanceTrials,
} from "../db/tables.ts";
import { type EnvironmentFact, productionOf } from "../domain/proposal.ts";
import {
  type Condition,
  isTrialPlayed,
  type ReportContent,
  reportReadiness,
} from "../domain/report.ts";
import { defectsOf } from "./returns-list.ts";

type Campaign = RowOf<typeof acceptanceCampaigns>;
type ReturnRow = RowOf<typeof acceptanceReturns>;

const isDefect = (row: ReturnRow) => row.class === "blocking" || row.class === "minor";

/** The project's name, for the agency that may read it; empty otherwise. */
async function projectName(ctx: OperationContext, projectId: string): Promise<string> {
  try {
    const project = await ctx.call<{ name?: string }>("projects.get", { projectId });
    return project.name ?? "";
  } catch {
    return "";
  }
}

/** Where the version goes live, from the Technical deliverable's environments; null without one. */
async function productionAddress(ctx: OperationContext, projectId: string, version: string) {
  try {
    const listed = await ctx.call<{ items: EnvironmentFact[] }>("technical.items", {
      projectId,
      section: "environments",
      version,
    });
    return productionOf(listed.items);
  } catch {
    return null;
  }
}

/** The project's Owners, who get a copy of the signed report (KO-1010); none for who may not read the people. */
export async function ownersOf(ctx: OperationContext, projectId: string): Promise<string[]> {
  try {
    const { agency } = await ctx.call<{ agency: { id: string; role: string }[] }>(
      "projects.people",
      { projectId },
    );
    return agency.filter((person) => person.role === "owner").map((person) => person.id);
  } catch {
    return [];
  }
}

/** The client who signs: her full name and her company, for the agency that may read the project's people. */
async function signerOf(ctx: OperationContext, projectId: string) {
  try {
    const { clients } = await ctx.call<{
      clients: { name: string; company?: string | null; role: string | null }[];
    }>("projects.people", { projectId });
    const client = clients.find((person) => person.role !== "business") ?? clients[0];
    return client ? { name: client.name.trim(), company: client.company?.trim() || null } : null;
  } catch {
    return null;
  }
}

/** The one version every change request was planned in (`0.2.0`); null when none, several, or Later. */
function changesIn(returns: readonly { class: string; plannedIn?: string | null }[]) {
  const places = new Set(
    returns.filter((row) => row.class === "change").map((row) => row.plannedIn ?? null),
  );
  const [only] = [...places];
  return places.size === 1 && only && only !== "later" ? only : null;
}

/** The campaign's report as it stands now: its content, the four conditions and whether it is ready. */
export async function reportFacts(
  ctx: OperationContext,
  campaign: Campaign,
): Promise<{ content: ReportContent; conditions: Condition[]; ready: boolean }> {
  const where = { campaignId: campaign.id };
  const [scenarios, trials, returns, [notes], project, signer, production] = await Promise.all([
    ctx.db.select(acceptanceScenarios, { where }),
    ctx.db.select(acceptanceTrials, { where }),
    ctx.db.select(acceptanceReturns, {
      where,
      orderBy: [{ column: "createdAt", direction: "asc" }],
    }),
    ctx.db.select(acceptanceReleaseNotes, { where, limit: 1 }),
    projectName(ctx, campaign.projectId),
    signerOf(ctx, campaign.projectId),
    productionAddress(ctx, campaign.projectId, campaign.version),
  ]);
  const blocking = returns.filter((row) => row.class === "blocking" && row.closedAt == null);
  const tickets = await defectsOf(ctx, campaign.projectId, campaign.version, blocking);
  const played = trials.filter((trial) => isTrialPlayed(trial.state)).length;
  const scenariosPassed = scenarios.filter((row) => row.result === "passed").length;
  const trialsWorking = trials.filter((trial) => trial.state === "works").length;
  const { conditions, ready } = reportReadiness({
    trials: { played, total: trials.length },
    blocking: blocking.map((row) => ({
      ticket: row.ticket ?? null,
      state: tickets.get(row.id)?.state ?? null,
    })),
    toClassify: returns.filter((row) => row.class === "to_classify" && row.closedAt == null).length,
    checks: { passed: scenariosPassed, total: scenarios.length },
    notes: notes ? (notes.writtenBy as "koklo" | "rules" | "team") : null,
  });
  const content: ReportContent = {
    project,
    version: campaign.version,
    startsOn: campaign.startsOn,
    endsOn: campaign.endsOn,
    environment: campaign.environmentName,
    checks: {
      passed: scenariosPassed + trialsWorking,
      total: scenarios.length + trials.length,
    },
    trials: { played, total: trials.length },
    returns: {
      toFix: returns.filter((row) => isDefect(row) && row.closedAt == null).length,
      fixed: returns.filter((row) => isDefect(row) && row.closedAt != null).length,
      changes: returns.filter((row) => row.class === "change").length,
      changesIn: changesIn(returns),
    },
    fixed: returns.filter((row) => isDefect(row) && row.closedAt != null).map((row) => row.title),
    minor: returns
      .filter((row) => row.class === "minor" && row.closedAt == null)
      .map((row) => row.title),
    notes: {
      lines: campaign.groups.flatMap((group) => {
        const line = notes?.lines.find((candidate) => candidate.group === group.id);
        return line ? [{ title: group.title, text: line.text }] : [];
      }),
      later: notes?.later ?? null,
    },
    signer,
    commit: campaign.commit,
    production,
  };
  return { content, conditions, ready };
}

/**
 * The report of the campaign's current round (`R-1`, then `R-2` after a refusal) sent and not withdrawn; none before it
 * is sent.
 */
export async function sentReport(ctx: OperationContext, campaign: Campaign) {
  const [row] = await ctx.db.select(acceptanceReports, {
    where: { campaignId: campaign.id, number: campaign.number, withdrawnAt: null },
    orderBy: [{ column: "sentAt", direction: "desc" }],
    limit: 1,
  });
  return row;
}
