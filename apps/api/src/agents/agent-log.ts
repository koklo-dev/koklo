import { type Role, TEAM_MEMBERS_PERMISSION } from "@koklo/contract";
import { AGENT_CLIENTS, coreActivity, coreAgentTokens, projects, users } from "@koklo/db";
import { type AnyModule, defineOperation, type OperationContext, z } from "@koklo/kit";
import { and, count, desc, eq, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import { executorOf, spacesOf } from "../operations/context.ts";
import { roleGives } from "../operations/team.ts";
import { AGENT_ROWS } from "./team-agents.ts";

/**
 * What the agents did and what they may do (KO-911, boards FinAgentsActions and FinAgentsDroits). The log is the
 * platform's activity log (`core_activity`, actor kind `agent`), each line with the agent's product and its person;
 * the rights are the roles' own, row by row, from the same list as an agent's sheet (`AGENT_ROWS`).
 */

/** 10 actions a page (`1–10 sur 24`). */
export const ACTIONS_PER_PAGE = 10;

/**
 * How many of the latest lines a search reads: the words searched are the ones the reader sees, rendered in her
 * language, so they are matched here rather than in the database.
 */
export const SEARCHED_LINES = 2000;

/** The app a module's log line belongs to: its id and its title in the reader's language. */
function appOf(ctx: OperationContext, modules: readonly AnyModule[], operationId: string) {
  const owner = operationId.slice(0, operationId.indexOf("."));
  const app = modules.find((module) => module.id === owner)?.apps?.[0];
  return app ? { id: app.id, title: ctx.t(app.title) } : null;
}

const Action = z.object({
  id: z.uuid(),
  operationId: z.string(),
  /** What it did, in the reader's language. */
  text: z.string(),
  /** The app it happened in (`Tickets`), in the reader's language; null for the platform's own. */
  where: z.string().nullable(),
  /** That app's id, which the row opens; null for the platform's own. */
  appId: z.string().nullable(),
  projectId: z.uuid().nullable(),
  occurredAt: z.string(),
  agent: z.object({
    /** Its token's id; the agent may have been unplugged since: what it did stays. */
    id: z.uuid(),
    name: z.string(),
    client: z.enum(AGENT_CLIENTS),
    person: z.object({ id: z.string(), name: z.string() }),
  }),
});

/** The agents' lines the caller may read: the organization's own and those of the projects of the spaces she reaches. */
async function readable(ctx: OperationContext, personId: string | undefined): Promise<SQL> {
  const reached = [...(await spacesOf(ctx))];
  return and(
    eq(coreActivity.organizationId, ctx.organizationId),
    eq(coreActivity.actorKind, "agent"),
    personId ? eq(coreActivity.userId, personId) : undefined,
    or(
      isNull(coreActivity.projectId),
      reached.length > 0 ? inArray(projects.spaceId, reached) : undefined,
    ),
  ) as SQL;
}

export function agentActionsOperation(modules: readonly AnyModule[]) {
  return defineOperation({
    id: "agents.actions",
    summary:
      "What the team's agents did (KO-911), newest first, 10 a page (`page` from 1): each action in the reader's language, the app it happened in, its project, when, and the agent (its product, name and person), unplugged agents included: nothing is erased. `query` keeps the actions whose words, agent, person or app contain it (`TK-110`); `personId` keeps one person's agents. Only the projects the caller reaches. For the agency's people.",
    permission: TEAM_MEMBERS_PERMISSION,
    input: z.object({
      page: z.number().int().min(1).default(1),
      query: z.string().trim().max(80).optional(),
      personId: z.string().min(1).max(80).optional(),
    }),
    output: z.object({
      actions: z.array(Action),
      total: z.number().int(),
      page: z.number().int(),
      perPage: z.number().int(),
    }),
    effect: "read",
    async run({ input, ctx }) {
      const where = await readable(ctx, input.personId);
      const db = executorOf(ctx);
      const lines = () =>
        db
          .select({
            id: coreActivity.id,
            operationId: coreActivity.operationId,
            messageKey: coreActivity.messageKey,
            messageParams: coreActivity.messageParams,
            projectId: coreActivity.projectId,
            occurredAt: coreActivity.occurredAt,
            tokenId: coreAgentTokens.id,
            tokenName: coreAgentTokens.name,
            client: coreAgentTokens.client,
            personId: users.id,
            personName: users.name,
          })
          .from(coreActivity)
          .innerJoin(coreAgentTokens, sql`${coreAgentTokens.id}::text = ${coreActivity.actorId}`)
          .innerJoin(users, eq(users.id, coreAgentTokens.userId))
          .leftJoin(projects, eq(projects.id, coreActivity.projectId))
          .where(where)
          .orderBy(desc(coreActivity.occurredAt), desc(coreActivity.id));
      type Line = Awaited<ReturnType<typeof lines>>[number];
      const actionOf = (row: Line) => {
        const app = appOf(ctx, modules, row.operationId);
        return {
          id: row.id,
          operationId: row.operationId,
          text: ctx.t({ key: row.messageKey, params: row.messageParams }),
          where: app?.title ?? null,
          appId: app?.id ?? null,
          projectId: row.projectId,
          occurredAt: row.occurredAt.toISOString(),
          agent: {
            id: row.tokenId,
            name: row.tokenName,
            client: row.client,
            person: { id: row.personId, name: row.personName },
          },
        };
      };
      const from = (input.page - 1) * ACTIONS_PER_PAGE;
      const query = input.query?.toLocaleLowerCase(ctx.locale);
      if (query) {
        const found = (await lines().limit(SEARCHED_LINES))
          .map(actionOf)
          .filter((action) =>
            [action.text, action.where ?? "", action.agent.name, action.agent.person.name].some(
              (words) => words.toLocaleLowerCase(ctx.locale).includes(query),
            ),
          );
        return {
          actions: found.slice(from, from + ACTIONS_PER_PAGE),
          total: found.length,
          page: input.page,
          perPage: ACTIONS_PER_PAGE,
        };
      }
      const [rows, [counted]] = await Promise.all([
        lines().limit(ACTIONS_PER_PAGE).offset(from),
        db
          .select({ total: count() })
          .from(coreActivity)
          .innerJoin(coreAgentTokens, sql`${coreAgentTokens.id}::text = ${coreActivity.actorId}`)
          .leftJoin(projects, eq(projects.id, coreActivity.projectId))
          .where(where),
      ]);
      return {
        actions: rows.map(actionOf),
        total: counted?.total ?? 0,
        page: input.page,
        perPage: ACTIONS_PER_PAGE,
      };
    },
  });
}

/** The roles that connect an agent, in the matrix's order; Client and Suivi connect none (KO-910). */
const AGENT_ROLES = ["owner", "admin", "dev", "designer"] as const satisfies readonly Role[];
const ROW_IDS = AGENT_ROWS.map((row) => row.id) as [
  (typeof AGENT_ROWS)[number]["id"],
  ...(typeof AGENT_ROWS)[number]["id"][],
];

/** `yes`, `no`, or `never` for a human-only gesture: no agent does it, whatever the role. */
type Answer = "yes" | "no" | "never";

function answerOf(role: Role, row: (typeof AGENT_ROWS)[number]): Answer {
  if (row.humanOnly) return "never";
  return row.permission !== null && roleGives(role, row.permission) ? "yes" : "no";
}

/** The matrix: one column per group of roles giving the same answers, in the roles' order. */
export function rightsMatrix(): { roles: Role[]; answers: Record<string, Answer> }[] {
  const columns: { roles: Role[]; answers: Record<string, Answer> }[] = [];
  for (const role of AGENT_ROLES) {
    const answers = Object.fromEntries(AGENT_ROWS.map((row) => [row.id, answerOf(role, row)]));
    const same = columns.find((column) =>
      AGENT_ROWS.every((row) => column.answers[row.id] === answers[row.id]),
    );
    if (same) same.roles.push(role);
    else columns.push({ roles: [role], answers });
  }
  return columns;
}

export const agentRights = defineOperation({
  id: "agents.rights",
  summary:
    "What an agent may do by its person's role (KO-911): an agent has no rights of its own, it takes its person's. Rows readSpec, propose, takeTicket, pullRequest, editMockup (each the permission behind it), then freeze, merge and sign, which no agent ever does (human-only: refused to any agent token, whatever the role); one column per group of roles giving the same answers (owner, admin, dev, designer; Client and Suivi connect no agent), each answer yes, no or never. For the agency's people.",
  permission: TEAM_MEMBERS_PERMISSION,
  input: z.object({}),
  output: z.object({
    rows: z.array(z.object({ id: z.enum(ROW_IDS), humanOnly: z.boolean() })),
    columns: z.array(
      z.object({
        roles: z.array(z.enum(AGENT_ROLES)),
        answers: z.record(z.enum(ROW_IDS), z.enum(["yes", "no", "never"])),
      }),
    ),
  }),
  effect: "read",
  async run() {
    return {
      rows: AGENT_ROWS.map((row) => ({ id: row.id, humanOnly: row.humanOnly })),
      columns: rightsMatrix() as {
        roles: (typeof AGENT_ROLES)[number][];
        answers: Record<string, Answer>;
      }[],
    };
  },
});
