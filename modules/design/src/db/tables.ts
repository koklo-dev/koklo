import { defineTable, integer, person, text, uuid } from "@koklo/kit";

/**
 * The client's logo for a project (sprint 7 decision, KO-701): optional, set from the Design app's empty state, read by
 * Koklo when it proposes a design system (KO-702). A small PNG, JPEG or WebP picture kept as a data URL, the same rule
 * as the organization's logo (KO-103): never a link the pages would load. One row per project.
 */
export const designLogos = defineTable(
  "design_logos",
  {
    projectId: uuid().unique(),
    logo: text(),
  },
  { indexes: [{ columns: ["organizationId", "projectId"] }] },
);

/**
 * The changes the client asked for on the design system she was sent (KO-703, "Demander un changement" on her page
 * "La charte"): her words, on which revision and which sending, and when. A request is open while the team has not sent
 * the system to her again since: `sentAt` is still the `sent.at` of `design/system.yaml`. Her rows go with her when she
 * is erased.
 */
export const designChangeRequests = defineTable(
  "design_change_requests",
  {
    projectId: uuid(),
    /** The revision of the design system she read (`revision` of `design/system.yaml`). */
    revision: integer(),
    /** The sending she answered (`sent.at` of `design/system.yaml`, ISO 8601). */
    sentAt: text(),
    /** Who asked; erased with her. */
    userId: person().optional(),
    /** Her words, plain text. */
    text: text(),
  },
  { indexes: [{ columns: ["organizationId", "projectId"] }] },
);
