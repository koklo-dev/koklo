import {
  coreOperationSpecs,
  ORGANIZATION_ERASE_PERMISSION,
  type PrivacyRequest,
} from "@koklo/contract";
import { corePrivacyRequests, type Executor, members, sessions, users } from "@koklo/db";
import {
  type AnyOperation,
  Conflict,
  defineOperation,
  Forbidden,
  Invalid,
  NotFound,
  type OperationContext,
} from "@koklo/kit";
import { and, count, eq, ne } from "drizzle-orm";
import type { Access } from "../access.ts";
import { kitMessage } from "../messages.ts";
import { executorOf } from "../operations/context.ts";
import type { PrivacyQueue } from "./jobs.ts";

export interface PrivacyOperationsDeps {
  /** `can`, for an Owner erasing a member (`organization.erase`). */
  readonly access: Access;
  /** Where requests go to be prepared; absent where no job runs, and the request then says so. */
  readonly queue: PrivacyQueue | undefined;
}

/** The person the caller is, or acts for. */
function personIdOf(ctx: OperationContext): string {
  if (ctx.actor.kind === "system") throw new Forbidden({ key: "kit.error.personOnly" });
  return ctx.actor.userId;
}

/** Writes the request in the operation's transaction, then hands it to the job, which waits for the commit. */
async function request(
  executor: Executor,
  queue: PrivacyQueue | undefined,
  values: typeof corePrivacyRequests.$inferInsert,
): Promise<PrivacyRequest> {
  if (!queue) throw new Error("Privacy requests need the job queue (pg-boss).");
  const [row] = await executor
    .insert(corePrivacyRequests)
    .values(values)
    .returning({ id: corePrivacyRequests.id });
  if (!row) throw new Error("Privacy request not written");
  await queue.send({ requestId: row.id });
  return { requestId: row.id, status: "pending" };
}

/**
 * Who may be erased by whom (KO-027): a person may always erase herself; the organization's Owner may erase one of
 * its members who belongs to no other organization (she cannot erase what the person holds elsewhere). A person
 * outside the organization is not found. Erasing must not leave an organization with members but no Owner.
 */
async function checkErasure(
  executor: Executor,
  access: Access,
  ctx: OperationContext,
  target: string,
): Promise<{ email: string }> {
  const self = personIdOf(ctx);
  const [person] = await executor
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, target));
  const memberships = await executor
    .select({ organizationId: members.organizationId, role: members.role })
    .from(members)
    .where(eq(members.userId, target));
  if (target !== self) {
    const here = memberships.some((row) => row.organizationId === ctx.organizationId);
    if (!person || !here) throw new NotFound({ message: `Person ${target} not found` });
    const organization = { type: "organization", id: ctx.organizationId } as const;
    if (!(await access.can(ctx.actor, ORGANIZATION_ERASE_PERMISSION, organization))) {
      throw new Forbidden({ message: `${ORGANIZATION_ERASE_PERMISSION} refused` });
    }
    if (memberships.length > 1) throw new Forbidden({ key: "kit.error.eraseOtherOrganizations" });
  }
  if (!person) throw new NotFound({ message: "The person does not exist any more" });
  for (const { organizationId } of memberships.filter((row) => row.role === "owner")) {
    const [owners] = await executor
      .select({ n: count() })
      .from(members)
      .where(and(eq(members.organizationId, organizationId), eq(members.role, "owner")));
    const [others] = await executor
      .select({ n: count() })
      .from(members)
      .where(and(eq(members.organizationId, organizationId), ne(members.userId, target)));
    if ((owners?.n ?? 0) <= 1 && (others?.n ?? 0) > 0) {
      throw new Conflict({ key: "kit.error.lastOwner" });
    }
  }
  return { email: person.email };
}

/** GDPR operations (KO-027): a person's export and erasure, the organization's export. No screen yet (sprint 12). */
export function privacyOperations(deps: PrivacyOperationsDeps): readonly AnyOperation[] {
  const exportData = defineOperation({
    ...coreOperationSpecs.accountExportData,
    run: ({ ctx }) =>
      request(executorOf(ctx), deps.queue, {
        kind: "person-export",
        userId: personIdOf(ctx),
        organizationId: ctx.organizationId,
      }),
    log: () => kitMessage("kit.log.dataExportRequested"),
  });

  /**
   * Irreversible: on the screen the person confirms, an agent waits for its person's approval (ADR 0005), and the
   * input must repeat the account's email address. The person is signed out at once; the job erases her.
   */
  const erase = defineOperation({
    ...coreOperationSpecs.accountErase,
    async run({ input, ctx }) {
      const executor = executorOf(ctx);
      const target = input.userId ?? personIdOf(ctx);
      const { email } = await checkErasure(executor, deps.access, ctx, target);
      if (input.confirmation.toLowerCase() !== email.toLowerCase()) {
        throw new Invalid({ key: "kit.error.eraseConfirmation" });
      }
      await executor.delete(sessions).where(eq(sessions.userId, target));
      return request(executor, deps.queue, {
        kind: "erasure",
        userId: target,
        organizationId: ctx.organizationId,
      });
    },
    log: () => kitMessage("kit.log.accountErasureRequested"),
  });

  /** `organization.export` is checked before `run`: the Owner only. */
  const exportOrganization = defineOperation({
    ...coreOperationSpecs.organizationExport,
    run: ({ ctx }) =>
      request(executorOf(ctx), deps.queue, {
        kind: "organization-export",
        userId: personIdOf(ctx),
        organizationId: ctx.organizationId,
      }),
    log: () => kitMessage("kit.log.organizationExportRequested"),
  });

  return [exportData, erase, exportOrganization];
}
