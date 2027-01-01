import { deliverableRunsPrivacy } from "@koklo/kit";
import { technicalRuns } from "./db/tables.ts";

/**
 * What the module holds about a person (GDPR, KO-027): who asked Koklo for a proposal (`technical_runs`, KO-1308). The
 * runs she asked for are exported with her; erased, a run stays with the project without her name. The stack, the
 * requirements and the environments are in the project's spec repository, which the platform exports with the project.
 */
export const privacy = deliverableRunsPrivacy(technicalRuns);
