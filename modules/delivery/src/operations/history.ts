import { defineOperation, z } from "@koklo/kit";
import { deliveryDeployments } from "../db/tables.ts";
import { DEPLOYMENT_STATES } from "../domain/github.ts";
import { keptSettings } from "./settings.ts";

/** Ten deployments a page (board FinLivraisonHistorique: "1–10 sur 12"). */
export const HISTORY_PAGE = 10;
/** The most a project's history searches through. */
const HISTORY_MAX = 500;

export const HistoryOut = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      at: z.string(),
      environment: z.object({ id: z.string(), name: z.string(), named: z.enum(["team", "koklo"]) }),
      version: z.string().nullable(),
      ref: z.string(),
      refKind: z.enum(["branch", "tag"]),
      commit: z.string(),
      headline: z.string(),
      pullNumber: z.number().int().nullable(),
      mergedBy: z.string().nullable(),
      state: z.enum(DEPLOYMENT_STATES),
      health: z.enum(["checking", "answers", "silent"]).nullable(),
      runUrl: z.string().nullable(),
      source: z.enum(["github", "report"]),
    }),
  ),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  environments: z.array(
    z.object({ id: z.string(), name: z.string(), named: z.enum(["team", "koklo"]) }),
  ),
});
export type HistoryRead = z.output<typeof HistoryOut>;

/**
 * Every deployment Koklo recorded (KO-1103, board FinLivraisonHistorique): newest first, ten a page, for one environment
 * or all, searched in what went live (the commit's line, the pull request, the version, the ref, who merged).
 */
export const readHistory = defineOperation({
  id: "delivery.history",
  summary:
    "The project's deployments Koklo recorded (KO-1103), newest first, ten a page (`page` from 1): when, on which environment, what went live (the version, the ref and commit, the commit's or pull request's line), who merged it (a GitHub login), its result (queued, running, succeeded, failed; and for a go-live the site check) and its run on GitHub. `environment` keeps one environment (its id, from delivery.overview); `search` keeps those whose line, version, ref, commit or merger contains it. The agency's.",
  permission: "delivery.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    environment: z.string().max(200).optional(),
    search: z.string().trim().max(200).optional(),
    page: z.number().int().min(1).max(1000).default(1),
  }),
  output: HistoryOut,
  async run({ input, ctx }) {
    const settings = await keptSettings(ctx, input.projectId);
    const rows = await ctx.db.select(deliveryDeployments, {
      where: {
        projectId: input.projectId,
        ...(input.environment ? { environmentId: input.environment } : {}),
      },
      orderBy: [{ column: "startedAt", direction: "desc" }],
      limit: HISTORY_MAX,
    });
    const needle = input.search?.toLowerCase() ?? "";
    const found = needle
      ? rows.filter((row) =>
          [
            row.headline,
            row.version ?? "",
            row.ref,
            row.commit,
            row.mergedBy ?? "",
            row.pullTitle ?? "",
          ]
            .join(" ")
            .toLowerCase()
            .includes(needle),
        )
      : rows;
    const named = new Map(settings.environments.map((item) => [item.id, item]));
    const start = (input.page - 1) * HISTORY_PAGE;
    return {
      items: found.slice(start, start + HISTORY_PAGE).map((row) => {
        const environment = named.get(row.environmentId);
        return {
          id: row.id,
          at: (row.finishedAt ?? row.startedAt).toISOString(),
          environment: {
            id: row.environmentId,
            name: environment?.name ?? row.environmentName,
            named:
              environment?.named ??
              (row.environmentName.startsWith("delivery.") ? "koklo" : "team"),
          },
          version: row.version ?? null,
          ref: row.ref,
          refKind: row.refKind as "branch" | "tag",
          commit: row.commit.slice(0, 7),
          headline: row.headline,
          pullNumber: row.pullNumber ?? null,
          mergedBy: row.mergedBy ?? null,
          state: row.state as (typeof DEPLOYMENT_STATES)[number],
          health: (row.health ?? null) as "checking" | "answers" | "silent" | null,
          runUrl: row.runUrl ?? null,
          source: row.source as "github" | "report",
        };
      }),
      total: found.length,
      page: input.page,
      pageSize: HISTORY_PAGE,
      environments: settings.environments
        .filter((item) => item.trigger.kind !== "none")
        .map((item) => ({ id: item.id, name: item.name, named: item.named })),
    };
  },
});
