import { defineTable, text, uuid } from "@koklo/kit";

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
