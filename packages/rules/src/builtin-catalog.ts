import builtIn from "./catalog.json" with { type: "json" };
import type { Catalog } from "./catalog-types.ts";
import { parseCatalog } from "./parse-catalog.ts";

/** Catalog shipped with the package (src/catalog.json, JSON import with an attribute). */
export const loadBuiltInCatalog = (): Catalog => {
  const result = parseCatalog(JSON.stringify(builtIn));
  if (!result.ok) {
    throw new Error(`built-in catalog is invalid: ${result.error.code} ${result.error.message}`);
  }
  return result.value;
};
