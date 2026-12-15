import type { AiMonthConsumption } from "@koklo/domain";

export type AiCapState = "ok" | "warning" | "suspended";

/** Alert threshold: 80% of the cap (4/5, in integers to avoid floats). */
const WARN_NUM = 4;
const WARN_DEN = 5;

/** Absent `cap` = no cap (A1); exactly at the cap, calls are suspended. */
export const capStateOf = (
  consumption: AiMonthConsumption,
  cap: number | undefined,
): AiCapState => {
  if (cap === undefined) {
    return "ok";
  }
  if (consumption.costMicroUsd >= cap) {
    return "suspended";
  }
  return consumption.costMicroUsd * WARN_DEN >= cap * WARN_NUM ? "warning" : "ok";
};
