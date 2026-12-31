import type { OperationContext } from "@koklo/kit";

/** The single file of a kind (`design/system.yaml`), with its key and version for a write. */
export async function held<T>(ctx: OperationContext, kind: string) {
  const [item] = await ctx.spec.list(kind);
  return item ? { key: item.key, version: item.version, data: item.data as T } : undefined;
}
