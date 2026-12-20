import { coreActivity, type Database, type Executor } from "@koklo/db";
import {
  type AnyOperation,
  activityMessageOf,
  type Door,
  type KitEmit,
  type OperationContext,
  type OperationInput,
  type OperationOutput,
  parseOperationInput,
  runParsedOperation,
} from "@koklo/kit";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { type EventCatalog, moduleIdOf } from "./catalog.ts";
import { createEmit } from "./emit.ts";
import { scopeColumns, scopeOf } from "./scope.ts";

export interface EventRuntime {
  readonly db: Database;
  readonly catalog: EventCatalog;
}

export interface OperationCall<Op extends AnyOperation> {
  readonly operation: Op;
  readonly input: OperationInput<Op>;
  /** `null` when the platform calls by itself (a subscription, a job). */
  readonly door: Door | null;
  /** The project version the call is about, for the log entry (ADR 0002). */
  readonly version?: string | null;
  /**
   * Builds the operation's context on the given executor. A write gets its transaction, so whatever it writes commits
   * or rolls back together with its events and its log entry. `emit` is provided here and replaces the context's.
   */
  readonly contextFor: (db: Executor) => OperationContext;
}

const readOnlyEmit: KitEmit = (name) =>
  Promise.reject(new Error(`A read operation cannot emit ${name}.`));

/**
 * Runs an operation for a door (permission checks stay with the caller): a read runs as is; a write runs in one
 * transaction with its events (`ctx.emit`) and its activity log entry (KO-007).
 */
export async function performOperation<Op extends AnyOperation>(
  runtime: EventRuntime,
  call: OperationCall<Op>,
): Promise<OperationOutput<Op>> {
  const { operation } = call;
  const input = await parseOperationInput(operation, call.input);
  if (operation.effect === "read") {
    return runParsedOperation(operation, input, {
      ...call.contextFor(runtime.db),
      emit: readOnlyEmit,
    });
  }
  // Slow work (a provider call) happens here, before a pooled connection is held by the transaction.
  const prepared = operation.prepare
    ? await operation.prepare({
        input,
        ctx: { ...call.contextFor(runtime.db), emit: readOnlyEmit },
      })
    : undefined;
  return runtime.db.transaction(async (tx) => {
    const base = call.contextFor(tx);
    const scope = scopeOf(base, call.door);
    const emit = createEmit(tx, runtime.catalog, scope, moduleIdOf(operation.id));
    const output = await runParsedOperation(operation, input, { ...base, emit }, prepared);
    // A log that answers null says the call changed nothing worth a line (a refused key is not "saved").
    if (operation.log?.({ input, output }) === null) return output;
    // A call made before the person belongs to any organization (her own settings) has none to record it in.
    if (!scope.organizationId) return output;
    const message = activityMessageOf(operation, input, output);
    const columns = scopeColumns(scope);
    if (operation.logWindowMinutes) {
      // The same person already left this line a moment ago (an autosave): one entry says it.
      const [recent] = await tx
        .select({ id: coreActivity.id })
        .from(coreActivity)
        .where(
          and(
            eq(coreActivity.organizationId, columns.organizationId),
            columns.projectId === null
              ? isNull(coreActivity.projectId)
              : eq(coreActivity.projectId, columns.projectId),
            eq(coreActivity.actorKind, columns.actorKind),
            columns.userId === null
              ? isNull(coreActivity.userId)
              : eq(coreActivity.userId, columns.userId),
            eq(coreActivity.operationId, operation.id),
            eq(coreActivity.messageKey, message.key),
            sql`${coreActivity.messageParams} = ${JSON.stringify(message.params ?? {})}::jsonb`,
            gt(
              coreActivity.occurredAt,
              sql`now() - make_interval(mins => ${operation.logWindowMinutes})`,
            ),
          ),
        )
        .limit(1);
      if (recent) return output;
    }
    await tx.insert(coreActivity).values({
      ...columns,
      operationId: operation.id,
      messageKey: message.key,
      messageParams: message.params ?? {},
      version: call.version ?? null,
    });
    return output;
  });
}
