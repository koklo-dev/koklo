import { definePrivacy } from "@koklo/kit";

/**
 * What the module holds about a person: nothing. An agent is a personal agent token, the platform's own data
 * (`core_agent_tokens`), which its export and erasure already cover (KO-027).
 */
export const privacy = definePrivacy({
  exportPerson: async () => ({}),
  erasePerson: async () => undefined,
  exportOrganization: async () => ({}),
});
