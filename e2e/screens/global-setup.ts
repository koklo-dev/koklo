import { rmSync } from "node:fs";
import { REPORT_DIR } from "./screens-index.ts";

/** Each run starts from an empty report: what it shows is this run's comparison only. */
export default function globalSetup(): void {
  rmSync(REPORT_DIR, { recursive: true, force: true });
}
