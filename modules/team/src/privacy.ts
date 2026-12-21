import { definePrivacy } from "@koklo/kit";

/**
 * What the module holds about a person: nothing. The members, their roles and the invitations are the platform's own
 * data (the organization's tables), which its export and erasure already cover (KO-027).
 */
export const privacy = definePrivacy({
  exportPerson: async () => ({}),
  erasePerson: async () => undefined,
  exportOrganization: async () => ({}),
});
