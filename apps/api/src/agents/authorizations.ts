import { AGENT_CLIENTS, coreAgentAuthorizations, members, users } from "@koklo/db";
import { defineOperation, Forbidden, NotFound, type OperationContext, z } from "@koklo/kit";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { kitMessage } from "../messages.ts";
import { executorOf } from "../operations/context.ts";
import { OWN_PERMISSION } from "../operations/registry.ts";
import { canConnect, normalizedUserCode } from "./oauth.ts";

/**
 * The person's side of an agent's request to connect (KO-910): what her agents ask, and her answer. The authorization
 * server (`oauth.ts`) records the request; the Agents window shows it (`Claude Code veut se brancher à Koklo`) and
 * answers it with `agents.authorize` or `agents.refuse`, which only a person can call, never an agent. The token is
 * minted later, when the agent redeems its code: no operation ever gives it.
 */

/** The person, never her agent: an agent cannot let another agent in. */
function personOf(ctx: OperationContext): string {
  if (ctx.actor.kind !== "person") {
    throw new Forbidden({ key: "kit.error.personOnly", message: "Only a person can do this" });
  }
  return ctx.actor.userId;
}

const Request = z.object({
  id: z.uuid(),
  flow: z.enum(["code", "device"]),
  client: z.enum(AGENT_CLIENTS),
  /** The name the agent gives itself ("Claude Code"). */
  name: z.string(),
  /** Its machine, as the agent names it or as Koklo says it from the browser ("Mac d’Awa"); null when unknown. */
  machine: z.string().nullable(),
  /** The place of the agent's time zone, else of the person's ("Paris"); null for UTC. */
  place: z.string().nullable(),
  createdAt: z.date(),
  expiresAt: z.date(),
  /** `connected`: the agent redeemed its code and holds its token (`tokenId`, never the token). */
  state: z.enum(["pending", "approved", "refused", "expired", "connected"]),
  tokenId: z.uuid().nullable(),
});
type RequestView = z.infer<typeof Request>;

/** `Europe/Paris` → `Paris`, `America/New_York` → `New York`; nothing for UTC. */
export function placeOf(timeZone: string | null | undefined): string | null {
  const city = timeZone?.split("/").at(-1);
  return timeZone?.includes("/") && city ? city.replaceAll("_", " ") : null;
}

const VOWEL = /^[aeiouyhàâäéèêëîïôöûüœ]/i;

/** The machine the agent does not name, from the person's browser: `Mac d’Awa`, `Awa’s Mac`. */
function machineOf(ctx: OperationContext, platform: string | null, person: string): string | null {
  if (!platform) return null;
  const name = person.trim().split(/\s+/)[0] ?? person;
  return ctx.t({
    key: "agents.machine.of",
    params: { device: platform, name, vowel: VOWEL.test(name) ? "yes" : "no" },
  });
}

type Row = typeof coreAgentAuthorizations.$inferSelect;

function viewOf(ctx: OperationContext, row: Row, person: string): RequestView {
  const lapsed = row.state === "pending" && row.expiresAt <= new Date();
  return {
    id: row.id,
    flow: row.flow,
    client: row.client,
    name: row.clientName,
    machine: row.machine ?? machineOf(ctx, row.platform, person),
    place: placeOf(row.timeZone ?? ctx.timeZone),
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    state: row.tokenId ? "connected" : lapsed ? "expired" : row.state,
    tokenId: row.tokenId,
  };
}

async function personName(ctx: OperationContext, userId: string): Promise<string> {
  const [row] = await executorOf(ctx)
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, userId));
  return row?.name ?? "";
}

/**
 * The requests the caller may see: hers in the organization, the one her browser landed on when nobody was signed in
 * there yet (`requestId`), and the device request whose code she typed (`userCode`).
 */
async function requestsOf(
  ctx: OperationContext,
  userId: string,
  asked: { requestId?: string | undefined; userCode?: string | undefined },
): Promise<Row[]> {
  const code = asked.userCode ? normalizedUserCode(asked.userCode) : undefined;
  const since = new Date(Date.now() - 60 * 60_000);
  return executorOf(ctx)
    .select()
    .from(coreAgentAuthorizations)
    .where(
      and(
        gt(coreAgentAuthorizations.createdAt, since),
        or(
          and(
            eq(coreAgentAuthorizations.userId, userId),
            eq(coreAgentAuthorizations.organizationId, ctx.organizationId),
          ),
          asked.requestId
            ? and(
                eq(coreAgentAuthorizations.id, asked.requestId),
                eq(coreAgentAuthorizations.flow, "code"),
                isNull(coreAgentAuthorizations.userId),
              )
            : undefined,
          code
            ? and(
                eq(coreAgentAuthorizations.userCode, code),
                eq(coreAgentAuthorizations.flow, "device"),
                isNull(coreAgentAuthorizations.userId),
                eq(coreAgentAuthorizations.state, "pending"),
                gt(coreAgentAuthorizations.expiresAt, new Date()),
              )
            : undefined,
        ),
      ),
    )
    .orderBy(desc(coreAgentAuthorizations.createdAt))
    .limit(10);
}

/** The caller's role in the organization: what `canConnect` reads. */
export async function roleOf(ctx: OperationContext, userId: string): Promise<string | null> {
  const [row] = await executorOf(ctx)
    .select({ role: members.role })
    .from(members)
    .where(and(eq(members.organizationId, ctx.organizationId), eq(members.userId, userId)));
  return row?.role ?? null;
}

const Asked = z.object({
  /** The request the agent's browser landed on (`/authorize/<id>`). */
  requestId: z.uuid().optional(),
  /** The code a device request shows (`WDJB-MJHT`), as the person typed it. */
  userCode: z.string().max(20).optional(),
});

export const listAuthorizations = defineOperation({
  id: "agents.authorizations",
  summary:
    "The caller's agents asking to connect (KO-910), newest first, from the last hour: each with its flow (code or device), product, name, machine, place (from its time zone, never its address), when it asked and lapses, and its state (pending, approved, refused, expired, connected with its token's id, never the token). `requestId` adds the request the caller's browser landed on, `userCode` the device request whose code the caller typed. Also whether the caller's role connects an agent (the client side never does).",
  permission: OWN_PERMISSION,
  input: Asked,
  output: z.object({ canConnect: z.boolean(), requests: z.array(Request) }),
  effect: "read",
  async run({ input, ctx }) {
    if (ctx.actor.kind === "system") return { canConnect: false, requests: [] };
    const userId = ctx.actor.userId;
    const [rows, name, role] = await Promise.all([
      requestsOf(ctx, userId, input),
      personName(ctx, userId),
      roleOf(ctx, userId),
    ]);
    return { canConnect: canConnect(role), requests: rows.map((row) => viewOf(ctx, row, name)) };
  },
});

const notFound = (id: string) =>
  new NotFound({ key: "agents.error.requestGone", message: `Request ${id} is no longer open` });

/**
 * Answers a pending request of the caller's, or an unclaimed one she reached (the browser she signed in on, the code
 * she typed), which becomes hers: `Autoriser` also needs a role that connects an agent.
 */
async function answer(
  ctx: OperationContext,
  input: z.infer<typeof Answer>,
  approve: boolean,
): Promise<{ id: string; name: string; state: "approved" | "refused" }> {
  const userId = personOf(ctx);
  const [row] = (await requestsOf(ctx, userId, input)).filter(
    (one) => one.id === input.requestId && one.state === "pending" && one.expiresAt > new Date(),
  );
  if (!row) throw notFound(input.requestId);
  if (approve && !canConnect(await roleOf(ctx, userId))) {
    throw new Forbidden({
      key: "agents.error.roleCannotConnect",
      message: "The client side connects no agent.",
    });
  }
  const machine = row.machine ?? machineOf(ctx, row.platform, await personName(ctx, userId));
  const [done] = await executorOf(ctx)
    .update(coreAgentAuthorizations)
    .set({
      state: approve ? "approved" : "refused",
      userId,
      organizationId: ctx.organizationId,
      machine,
      answeredAt: new Date(),
    })
    .where(
      and(eq(coreAgentAuthorizations.id, row.id), eq(coreAgentAuthorizations.state, "pending")),
    )
    .returning({ id: coreAgentAuthorizations.id });
  if (!done) throw notFound(input.requestId);
  return { id: row.id, name: row.clientName, state: approve ? "approved" : "refused" };
}

const Answer = Asked.extend({ requestId: z.uuid() });
const Answered = z.object({
  id: z.uuid(),
  name: z.string(),
  state: z.enum(["approved", "refused"]),
});

export const authorizeAgent = defineOperation({
  id: "agents.authorize",
  summary:
    "Lets an agent that asked to connect in (KO-910; `requestId` from agents.authorizations, with `userCode` for a device request the caller typed the code of): it will act with the caller's rights once it redeems its code, and gets its personal token then, never shown. Only a person, never an agent, and not the client side.",
  permission: OWN_PERMISSION,
  input: Answer,
  output: Answered,
  effect: "write",
  // Letting an agent in is a human gesture (KO-911): no agent token answers for its person.
  humanOnly: true,
  run: ({ input, ctx }) => answer(ctx, input, true),
  log: ({ output }) => kitMessage("kit.log.agentAuthorized", { name: output.name }),
});

export const refuseAgent = defineOperation({
  id: "agents.refuse",
  summary:
    "Refuses an agent that asked to connect (KO-910; `requestId` from agents.authorizations, with `userCode` for a device request): it gets no token. Only a person, never an agent.",
  permission: OWN_PERMISSION,
  input: Answer,
  output: Answered,
  effect: "write",
  humanOnly: true,
  run: ({ input, ctx }) => answer(ctx, input, false),
  log: ({ output }) => kitMessage("kit.log.agentRefused", { name: output.name }),
});
