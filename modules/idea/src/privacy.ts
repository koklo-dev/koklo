import { definePrivacy } from "@koklo/kit";

/**
 * What the module holds about a person, and how it exports and erases it (GDPR, KO-027). It holds nothing yet: the
 * exports are empty and there is nothing to erase. When a table gets a person column (`person()`, or a column named
 * `userId`, `email`, `…UserId`, `…Email`), startup refuses the module until these handlers deal with it: export the
 * rows that name the person, set her authorship to null on erasure (shown as "Former member"), and keep the content
 * that belongs to the project. `tablePrivacy([table, …])` from `@koklo/kit` does exactly that for author columns.
 */
export const privacy = definePrivacy({
  exportPerson: async () => ({}),
  erasePerson: async () => undefined,
  exportOrganization: async () => ({}),
});
