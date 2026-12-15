import { applyAdds } from "./compose-add.ts";
import type { Context } from "./compose-context.ts";
import { applyLocks } from "./compose-lock.ts";
import { applyOverrides } from "./compose-override.ts";
import { applyWaivers } from "./compose-waiver.ts";
import type { RuleLayer } from "./layer-types.ts";
import type { RulesError } from "./rules-error.ts";

/** Composes the layers (already sorted by level) over the catalog: additions, overrides, waivers,
 *  then the layer's locks, which only apply to the following layers. */
export const composeLayers = (
  ctx: Context,
  layers: readonly RuleLayer[],
): RulesError | undefined => {
  for (const layer of layers) {
    const error = applyAdds(ctx, layer);
    if (error !== undefined) return error;
    applyOverrides(ctx, layer);
    applyWaivers(ctx, layer);
    applyLocks(ctx, layer);
  }
  return undefined;
};
