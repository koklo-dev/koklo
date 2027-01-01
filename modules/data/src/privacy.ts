import { definePrivacy } from "@koklo/kit";

/**
 * What the module holds about a person (GDPR, KO-027): nothing. Its tables and sample sets are in the project's spec
 * repository, which the platform exports and keeps with the project; the module has no table of its own.
 */
export const privacy = definePrivacy({
  exportPerson: async () => ({}),
  erasePerson: async () => undefined,
  exportOrganization: async () => ({}),
});
