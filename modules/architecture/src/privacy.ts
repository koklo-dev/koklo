import { deliverableRunsPrivacy } from "@koklo/kit";
import { architectureRuns } from "./db/tables.ts";

/**
 * What the module holds about a person (GDPR, KO-027): who asked Koklo for a proposal (`architecture_runs`, KO-1310).
 * The runs she asked for are exported with her; erased, a run stays with the project without her name. The components,
 * decisions and flows are in the project's spec repository, which the platform exports with the project.
 */
export const privacy = deliverableRunsPrivacy(architectureRuns);
