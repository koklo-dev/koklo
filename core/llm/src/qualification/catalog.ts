import { AI_USAGES, type QualifiedModel } from "@koklo/domain";
import type { QualificationReport } from "./run.ts";

/** Catalog of qualified models: a model appears in it only for the uses it passed. */
export const buildCatalog = (
  entries: readonly { readonly report: QualificationReport; readonly economy: boolean }[],
): QualifiedModel[] =>
  entries.flatMap(({ report, economy }) => {
    const usages = AI_USAGES.filter((usage) => report.usages[usage].qualified);
    return usages.length === 0
      ? []
      : [{ provider: report.provider, model: report.model, usages, economy }];
  });
