import { randomUUID } from "node:crypto";
import {
  ASSIGNABLE_ROLES,
  type AssignableRole,
  coreOperationSpecs,
  INVITATION_VALID_DAYS,
  MAX_INVITATIONS_PER_CALL,
  type TeamInvitation,
} from "@koklo/contract";
import { invitations, members, organizations, users } from "@koklo/db";
import {
  type AnyOperation,
  Conflict,
  defineOperation,
  defineOrganizationProposal,
  Forbidden,
  Invalid,
  NotFound,
  type OperationContext,
  RateLimited,
} from "@koklo/kit";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { proposeInvitationsInstructions } from "../agent/team-instructions.ts";
import { invitationMailOf } from "../emails.ts";
import type { Limits } from "../limits/config.ts";
import type { RateLimitStore } from "../limits/rate-limit-store.ts";
import { kitMessage } from "../messages.ts";
import { executorOf, onlySpaceIdOf } from "./context.ts";

const DAY_MS = 86_400_000;
/** An invitation can be sent again once in this time: a click on "Resend" cannot become a stream of emails. */
const RESEND_COOLDOWN_SECONDS = 600;

const isAssignable = (value: string | null): value is AssignableRole =>
  value !== null && (ASSIGNABLE_ROLES as readonly string[]).includes(value);

export const emailOf = (value: string) => value.trim().toLowerCase();
const isAddress = (value: string) => z.email().safeParse(value).success;

/** Whether the address stands in the sentence as a whole address, not as the end or the start of a longer one. */
function isWrittenIn(sentence: string, email: string): boolean {
  const longer = /[a-z0-9._%+\-@]/;
  for (let at = sentence.indexOf(email); at !== -1; at = sentence.indexOf(email, at + 1)) {
    const before = sentence[at - 1];
    const after = sentence[at + email.length];
    if (!(before && longer.test(before)) && !(after && /[a-z0-9_%+\-@]/.test(after))) return true;
  }
  return false;
}

/** The role a word names: the ids of the four, and "developer" for `dev`. */
function roleOfWord(word: string): AssignableRole | undefined {
  const role = word.trim().toLowerCase();
  const named = role === "developer" ? "dev" : role;
  return isAssignable(named) ? named : undefined;
}

/**
 * The invitations are Better Auth's own table (`invitations`), written here under the team's rules, because the plugin's
 * routes (`/organization/invite-member`, `/organization/cancel-invitation`) are closed: they would let an Admin invite
 * an Owner, invite someone who is already in, or invite the same address twice. The organization's lock is the one the
 * role changes take (`team:<organization>`), so the checks and the writes below line up with them.
 */
export async function lockTeam(ctx: OperationContext): Promise<void> {
  await executorOf(ctx).execute(
    sql`select pg_advisory_xact_lock(hashtext(${`team:${ctx.organizationId}`}))`,
  );
}

export function callerOf(ctx: OperationContext): string {
  if (ctx.actor.kind === "system") throw new Forbidden({ key: "kit.error.noPerson" });
  // A token limited to one space manages nothing of the organization.
  if (onlySpaceIdOf(ctx)) throw new Forbidden({ message: "team.manage refused" });
  return ctx.actor.userId;
}

/** The role the caller holds in the organization (the plugin's table), or null. */
export async function roleOfCaller(ctx: OperationContext, userId: string): Promise<string | null> {
  const [row] = await executorOf(ctx)
    .select({ role: members.role })
    .from(members)
    .where(and(eq(members.organizationId, ctx.organizationId), eq(members.userId, userId)));
  return row?.role ?? null;
}

/** The addresses that already belong to the organization (any role, the client side included). */
export async function membersAmong(ctx: OperationContext, addresses: readonly string[]) {
  if (addresses.length === 0) return new Set<string>();
  const rows = await executorOf(ctx)
    .select({ email: users.email })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(
      and(
        eq(members.organizationId, ctx.organizationId),
        inArray(sql`lower(${users.email})`, [...addresses]),
      ),
    );
  return new Set(rows.map((row) => row.email.toLowerCase()));
}

/** The addresses with an invitation still waiting (not accepted, not canceled) and not past its date. */
export async function waitingAmong(ctx: OperationContext, addresses: readonly string[]) {
  if (addresses.length === 0) return new Set<string>();
  const rows = await executorOf(ctx)
    .select({ email: invitations.email })
    .from(invitations)
    .where(
      and(
        eq(invitations.organizationId, ctx.organizationId),
        eq(invitations.status, "pending"),
        gt(invitations.expiresAt, new Date()),
        inArray(sql`lower(${invitations.email})`, [...addresses]),
      ),
    );
  return new Set(rows.map((row) => row.email.toLowerCase()));
}

/** The names the email speaks with: who invites, and where. Typed by people, so parameters, never messages. */
export async function senderOf(ctx: OperationContext, userId: string) {
  const db = executorOf(ctx);
  const [[person], [organization]] = await Promise.all([
    db.select({ name: users.name }).from(users).where(eq(users.id, userId)),
    db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, ctx.organizationId)),
  ]);
  return { inviter: person?.name ?? "", organization: organization?.name ?? "" };
}

const asInvitation = (
  row: {
    id: string;
    email: string;
    role: string | null;
    expiresAt: Date;
  },
  invitedBy: string | null,
): TeamInvitation => ({
  id: row.id,
  email: row.email,
  role: isAssignable(row.role) ? row.role : null,
  status: "pending",
  expiresAt: row.expiresAt.toISOString(),
  invitedBy,
  acceptedAt: null,
});

export interface InvitationOperationsDeps {
  /** The address people reach Koklo at: the invitation's link is built on it. */
  readonly publicUrl: string;
  /** Counters of the invitation emails (KO-026's store), shared by every API process. */
  readonly rateLimits: RateLimitStore;
  readonly limits: Pick<Limits, "authEmailAddress" | "invitationsPerOrganization">;
}

/**
 * The mail side of an invitation, shared by the team's and the project's (KO-304): the throttles and the queued email.
 */
export function invitationMailing(deps: InvitationOperationsDeps) {
  /**
   * Every email an invitation sends counts against two budgets: the address that receives it (whoever invites it, the
   * same rule as the sign-in emails) and the organization's day. Counted outside the transaction, so a refused call
   * still uses its share: a loop of failing calls cannot be a way around.
   */
  const spendMail = async (ctx: OperationContext, addresses: readonly string[]) => {
    for (const email of addresses) {
      const toAddress = await deps.rateLimits.hit(
        `invitation:address:${email}`,
        deps.limits.authEmailAddress,
      );
      if (!toAddress.allowed) {
        throw new RateLimited({
          retryAfterSeconds: toAddress.retryAfterSeconds,
          message: "Too many invitation emails for this address",
        });
      }
      const ofDay = await deps.rateLimits.hit(
        `invitation:organization:${ctx.organizationId}`,
        deps.limits.invitationsPerOrganization,
      );
      if (!ofDay.allowed) {
        throw new RateLimited({
          retryAfterSeconds: ofDay.retryAfterSeconds,
          message: "Too many invitation emails for the organization today",
        });
      }
    }
  };

  /** Queues the invitation's email: the link goes to the page of KO-303, built once in `emails.ts`. */
  const announce = async (
    ctx: OperationContext,
    sender: { inviter: string; organization: string },
    invitation: {
      id: string;
      email: string;
      expiresAt: Date;
      role?: string | null;
      project?: string | null;
    },
  ) => {
    await ctx.mail.send(invitationMailOf(deps.publicUrl, ctx.organizationId, sender, invitation));
  };
  return { spendMail, announce };
}

export function invitationOperations(deps: InvitationOperationsDeps): readonly AnyOperation[] {
  const { spendMail, announce } = invitationMailing(deps);

  const invite = defineOperation({
    ...coreOperationSpecs.teamInvite,
    async run({ input, ctx }) {
      const db = executorOf(ctx);
      const callerId = callerOf(ctx);
      await lockTeam(ctx);
      const callerRole = await roleOfCaller(ctx, callerId);
      const drafts = input.invitations.map((draft) => ({ ...draft, email: emailOf(draft.email) }));
      // Only an Owner gives the Owner role, here as in `team.changeRole`.
      if (drafts.some((draft) => draft.role === "owner") && callerRole !== "owner") {
        throw new Forbidden({ key: "kit.error.ownerOnly" });
      }
      const addresses = drafts.map((draft) => draft.email);
      const twice = addresses.find((email, index) => addresses.indexOf(email) !== index);
      if (twice) throw new Invalid({ key: "kit.error.duplicateAddress", params: { email: twice } });
      const [inside, waiting] = await Promise.all([
        membersAmong(ctx, addresses),
        waitingAmong(ctx, addresses),
      ]);
      for (const email of addresses) {
        if (inside.has(email)) {
          throw new Conflict({ key: "kit.error.alreadyMember", params: { email } });
        }
        if (waiting.has(email)) {
          throw new Conflict({ key: "kit.error.alreadyInvited", params: { email } });
        }
      }
      await spendMail(ctx, addresses);
      // An old invitation to the same address that nobody accepted in time gives way to the new one.
      await db
        .update(invitations)
        .set({ status: "canceled" })
        .where(
          and(
            eq(invitations.organizationId, ctx.organizationId),
            eq(invitations.status, "pending"),
            inArray(sql`lower(${invitations.email})`, addresses),
          ),
        );
      const sender = await senderOf(ctx, callerId);
      const expiresAt = new Date(Date.now() + INVITATION_VALID_DAYS * DAY_MS);
      const created: TeamInvitation[] = [];
      const sentAt = Date.now();
      for (const [index, draft] of drafts.entries()) {
        const row = {
          id: randomUUID(),
          organizationId: ctx.organizationId,
          email: draft.email,
          role: draft.role,
          status: "pending",
          expiresAt,
          inviterId: callerId,
        };
        // One call, one transaction, one clock: the order of the form is kept by a millisecond apart.
        await db.insert(invitations).values({ ...row, createdAt: new Date(sentAt + index) });
        await announce(ctx, sender, row);
        created.push(asInvitation(row, sender.inviter));
      }
      return { invitations: created };
    },
    // Addresses stay out of the log: erasing a person must be able to find all she is in (KO-027).
    log: ({ output }) =>
      kitMessage("kit.log.invitationsSent", { count: output.invitations.length }),
  });

  /** The invitation the call is about, in this organization and not closed; anything else is not found. */
  async function waitingInvitation(ctx: OperationContext, invitationId: string, callerId: string) {
    const [row] = await executorOf(ctx)
      .select({
        id: invitations.id,
        email: invitations.email,
        role: invitations.role,
        status: invitations.status,
        expiresAt: invitations.expiresAt,
      })
      .from(invitations)
      .where(
        and(eq(invitations.id, invitationId), eq(invitations.organizationId, ctx.organizationId)),
      )
      .for("update");
    if (!row || (row.status !== "pending" && row.status !== "accepted")) {
      throw new NotFound({ key: "kit.error.notFound" });
    }
    if (row.status === "accepted") throw new Conflict({ key: "kit.error.invitationAccepted" });
    // The Owner role is the Owners' to give, and so to send again or cancel.
    if (row.role === "owner" && (await roleOfCaller(ctx, callerId)) !== "owner") {
      throw new Forbidden({ key: "kit.error.ownerOnly" });
    }
    return row;
  }

  const resend = defineOperation({
    ...coreOperationSpecs.teamResendInvitation,
    async run({ input, ctx }) {
      const callerId = callerOf(ctx);
      await lockTeam(ctx);
      const row = await waitingInvitation(ctx, input.invitationId, callerId);
      if ((await membersAmong(ctx, [emailOf(row.email)])).size > 0) {
        throw new Conflict({ key: "kit.error.alreadyMember", params: { email: row.email } });
      }
      const cooldown = await deps.rateLimits.hit(`invitation:resend:${row.id}`, {
        limit: 1,
        windowSeconds: RESEND_COOLDOWN_SECONDS,
      });
      if (!cooldown.allowed) {
        throw new Conflict({
          key: "kit.error.invitationResendCooldown",
          params: { minutes: Math.ceil(cooldown.retryAfterSeconds / 60) },
        });
      }
      await spendMail(ctx, [emailOf(row.email)]);
      const expiresAt = new Date(Date.now() + INVITATION_VALID_DAYS * DAY_MS);
      await executorOf(ctx)
        .update(invitations)
        .set({ expiresAt, inviterId: callerId })
        .where(eq(invitations.id, row.id));
      const sender = await senderOf(ctx, callerId);
      await announce(ctx, sender, {
        id: row.id,
        email: row.email,
        expiresAt,
        role: row.role,
      });
      return asInvitation({ ...row, expiresAt }, sender.inviter);
    },
    log: () => kitMessage("kit.log.invitationResent", {}),
  });

  const cancel = defineOperation({
    ...coreOperationSpecs.teamCancelInvitation,
    async run({ input, ctx }) {
      const callerId = callerOf(ctx);
      await lockTeam(ctx);
      const row = await waitingInvitation(ctx, input.invitationId, callerId);
      await executorOf(ctx)
        .update(invitations)
        .set({ status: "canceled" })
        .where(eq(invitations.id, row.id));
      return { invitationId: row.id };
    },
    log: () => kitMessage("kit.log.invitationCanceled", {}),
  });

  /** What `prepare` reads on the server: who may be invited, and what Koklo's answer is checked against. */
  interface ProposalState {
    readonly inside: ReadonlySet<string>;
    readonly waiting: ReadonlySet<string>;
    readonly callerIsOwner: boolean;
    /** The sentence, lower-cased: an address Koklo proposes must be written in it, word for word. */
    readonly sentence: string;
  }

  const propose = defineOrganizationProposal<"team.proposeInvitations", ProposalState>({
    id: "team.proposeInvitations",
    summary: coreOperationSpecs.teamProposeInvitations.summary,
    permission: coreOperationSpecs.teamProposeInvitations.permission,
    target: "team.invite",
    instructions: proposeInvitationsInstructions,
    async prepare({ input, ctx }) {
      const callerId = callerOf(ctx);
      if (input.request.trim() === "") {
        throw new Invalid({ key: "kit.error.sentenceRequired", message: "No sentence given" });
      }
      const db = executorOf(ctx);
      // The addresses already in or invited are read here and kept from Koklo (they are people's data): the rules apply
      // to its answer in `select`.
      const [people, pending, callerRole] = await Promise.all([
        db
          .select({ email: users.email })
          .from(members)
          .innerJoin(users, eq(users.id, members.userId))
          .where(eq(members.organizationId, ctx.organizationId)),
        db
          .select({ email: invitations.email })
          .from(invitations)
          .where(
            and(
              eq(invitations.organizationId, ctx.organizationId),
              eq(invitations.status, "pending"),
              gt(invitations.expiresAt, new Date()),
            ),
          ),
        roleOfCaller(ctx, callerId),
      ]);
      return {
        state: {
          inside: new Set(people.map((row) => row.email.toLowerCase())),
          waiting: new Set(pending.map((row) => row.email.toLowerCase())),
          callerIsOwner: callerRole === "owner",
          sentence: input.request.toLowerCase(),
        },
        maxItems: MAX_INVITATIONS_PER_CALL,
        notices: [],
      };
    },
    select(items, state, ctx) {
      const kept: { key: string; title: string; body: string; why: string }[] = [];
      const dropped: { title: string; reason: string }[] = [];
      for (const item of items) {
        const email = emailOf(item.title);
        const role = roleOfWord(item.body);
        const drop = (reason: string) => dropped.push({ title: item.title, reason: ctx.t(reason) });
        if (!isAddress(email)) drop("kit.propose.notAnAddress");
        else if (!isWrittenIn(state.sentence, email)) drop("kit.propose.notInSentence");
        else if (!role) drop("kit.propose.notARole");
        else if (role === "owner" && !state.callerIsOwner) drop("kit.propose.ownerOnly");
        else if (state.inside.has(email)) drop("kit.propose.alreadyMember");
        else if (state.waiting.has(email)) drop("kit.propose.alreadyInvited");
        else if (kept.some((entry) => entry.key === email)) drop("kit.propose.duplicate");
        else kept.push({ key: email, title: email, body: role, why: item.why });
      }
      return { kept, dropped };
    },
    output(item, _input, state) {
      // The address is the title the person sees, edited or not: a card edited by hand keeps its old `key`.
      const email = emailOf(item.title);
      const role = roleOfWord(item.body);
      if (!isAddress(email) || !role) {
        throw new Invalid({ key: "kit.error.invalidInput", message: "Not an invitation" });
      }
      if (role === "owner" && !state.callerIsOwner) {
        throw new Forbidden({ key: "kit.error.ownerOnly" });
      }
      return { invitations: [{ email, role }] };
    },
  });

  return [invite, resend, cancel, propose];
}
