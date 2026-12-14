import { z } from "zod";
import type { OperationContext } from "./context.ts";
import { defineOperation, type Operation, type OperationRunArgs } from "./operation.ts";

/**
 * Search ⌘K (KO-011): a module adds its results by declaring an optional `<module>.search` operation, made with
 * `defineSearch`. The desktop calls every enabled module's search the person may use, and shows one group per module.
 */
export const SEARCH_OPERATION_NAME = "search";
/** Results a module returns at most for one query. */
export const SEARCH_LIMIT = 8;

const messageParams = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));

export const searchInput = z.object({
  query: z.string().trim().min(1).max(200),
  /** The project open on the desktop; `null` on the organization's desktop. */
  projectId: z.uuid().nullable().default(null),
  limit: z.number().int().min(1).max(20).default(SEARCH_LIMIT),
});

export const searchResult = z.object({
  /** Stable within the module (an entity key, a row id). */
  id: z.string().min(1),
  /** What people typed (a title, a name): shown as is, never translated. */
  title: z.string().min(1),
  /** The line under the title: a message of the module and its parameters, rendered in the reader's language. */
  detail: z.object({ key: z.string(), params: messageParams.optional() }).optional(),
  /** The module's app that opens the result, and the path inside its window. */
  app: z.string().min(1),
  path: z.string().startsWith("/").default("/"),
});

export const searchOutput = z.object({ items: z.array(searchResult).max(20) });

export type SearchInput = z.output<typeof searchInput>;
export type SearchResult = z.output<typeof searchResult>;
export type SearchOutput = z.input<typeof searchOutput>;

export interface SearchDefinition<ModuleId extends string> {
  readonly module: ModuleId;
  /** Usually `<module>.read`: results are only searched for people who may read them. */
  readonly permission: string;
  readonly summary?: string;
  run(args: OperationRunArgs<SearchInput, OperationContext>): Promise<SearchOutput>;
}

/** The `<module>.search` operation: a read with the shared input and output, so every door can call it. */
export function defineSearch<const ModuleId extends string>(
  definition: SearchDefinition<ModuleId>,
): Operation<`${ModuleId}.search`, typeof searchInput, typeof searchOutput> {
  return defineOperation({
    id: `${definition.module}.${SEARCH_OPERATION_NAME}` as const,
    summary: definition.summary ?? `Find ${definition.module} items matching a few words.`,
    permission: definition.permission,
    input: searchInput,
    output: searchOutput,
    effect: "read",
    run: definition.run,
  });
}

/** A module's search operation, when it declares one. */
export function searchOperationOf<Op extends { readonly id: string }>(module: {
  readonly id: string;
  readonly operations: readonly Op[];
}): Op | undefined {
  const id = `${module.id}.${SEARCH_OPERATION_NAME}`;
  return module.operations.find((op) => op.id === id);
}

/** A `<module>.search` must be a read with the shared schemas: the desktop calls it with `searchInput`. */
export function searchIssues(module: {
  readonly id: string;
  readonly operations: readonly {
    readonly id: string;
    readonly effect: string;
    readonly input: unknown;
    readonly output: unknown;
  }[];
}): string[] {
  const op = searchOperationOf(module);
  if (!op) return [];
  if (op.effect === "read" && op.input === searchInput && op.output === searchOutput) return [];
  return [
    `Operation ${op.id} is the module's search: declare it with defineSearch({ module, permission, run }).`,
  ];
}
