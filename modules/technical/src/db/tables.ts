import { defineDeliverableRuns } from "@koklo/kit";

/**
 * Koklo's proposals of the technique (KO-1308): who asked, at which depth, where the run stands (`writing`, `done`,
 * `failed`), what it counted and what Koklo left out. Made by the Kit's helper, the same table as `data_runs`. The
 * choices, requirements and environments themselves are in the spec.
 */
export const technicalRuns = defineDeliverableRuns("technical");
