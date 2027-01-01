import { defineDeliverableRuns } from "@koklo/kit";

/**
 * Koklo's proposals of the architecture (KO-1310): who asked, at which depth, where the run stands (`writing`, `done`,
 * `failed`), what it counted and what Koklo left out. Made by the Kit's helper, the same table as `data_runs` and
 * `technical_runs`. The components, decisions and flows themselves are in the spec.
 */
export const architectureRuns = defineDeliverableRuns("architecture");
