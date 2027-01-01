import { defineDeliverableRuns } from "@koklo/kit";

/**
 * Koklo's proposals of the data model (KO-1305): who asked, at which depth, where the run stands (`writing`, `done`,
 * `failed`), what it counted and what Koklo left out. Made by the Kit's helper, so `technical_runs` and
 * `architecture_runs` are the same table. The tables themselves are in the spec.
 */
export const dataRuns = defineDeliverableRuns("data");
