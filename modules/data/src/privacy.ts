import { deliverableRunsPrivacy } from "@koklo/kit";
import { dataRuns } from "./db/tables.ts";

/**
 * What the module holds about a person (GDPR, KO-027): who asked Koklo for a proposal (`data_runs`, KO-1305). The runs
 * she asked for are exported with her; erased, a run stays with the project without her name. The tables and sample
 * sets are in the project's spec repository, which the platform exports and keeps with the project.
 */
export const privacy = deliverableRunsPrivacy(dataRuns);
