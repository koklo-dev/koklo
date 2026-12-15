import type { Catalog } from "./catalog-types.ts";
import { frozenCopy } from "./freeze.ts";
import { KOKLO_STRICT_PROFILE_ID, kokloStrictProfile } from "./koklo-strict.ts";

/** Koklo catalog = `catalog` + `koklo-strict` profile + `strict.*` rules + locked ids
 *  added to `protectedRuleIds`. A pre-existing `strict.*` rule is replaced by the
 *  koklo-strict definition (never kept weaker). Pure (input intact, output frozen) and idempotent. */
export const withKokloStrict = (catalog: Catalog): Catalog => {
  const strictIds = new Set(kokloStrictProfile.rules.map((rule) => rule.id));
  const kept = catalog.rules.filter((rule) => !strictIds.has(rule.id));
  return frozenCopy({
    ...catalog,
    protectedRuleIds: [
      ...catalog.protectedRuleIds,
      ...kokloStrictProfile.lockedRuleIds.filter((id) => !catalog.protectedRuleIds.includes(id)),
    ],
    profiles: { ...catalog.profiles, [KOKLO_STRICT_PROFILE_ID]: kokloStrictProfile.profile },
    rules: [...kept, ...kokloStrictProfile.rules],
  });
};
