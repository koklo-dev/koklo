import { tablePrivacy } from "@koklo/kit";
import { deliveryDeployments } from "./db/tables.ts";

/**
 * What the module holds about a person (KO-027): the deployments her door reported (`delivery.report`). They are the
 * project's record: exported with her, kept without her name when she is erased. The GitHub logins of who merged are
 * GitHub's public facts of the repository, not a Koklo person.
 */
export const privacy = tablePrivacy([deliveryDeployments]);
