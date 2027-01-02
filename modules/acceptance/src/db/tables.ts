import { date, defineTable, integer, json, person, text, timestamp, uuid } from "@koklo/kit";
import { CAMPAIGN_STATES } from "../domain/campaign.ts";

/** A group of the signed version as the campaign took it: its folder, title and description, in the spec's order. */
export interface CampaignGroup {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}

/**
 * The acceptance campaigns (sprint 10 decisions): `R-` + `number`, unique in the project; the signed version tried
 * (`0.1.0`), the state (`open` while it runs, `sent` once the report went to the client, `signed` or `refused` by her),
 * the test environment (its name, address and the note the client reads on it), the repository and the commit tried,
 * its first and last days (calendar dates in the project's time zone), who opened it and when, when it was frozen (the
 * report sent), and the signed version's groups as the campaign took them (the signed version never changes, so its
 * pages never read the spec again for a title). Work tracking, never in the spec.
 */
export const acceptanceCampaigns = defineTable(
  "acceptance_campaigns",
  {
    projectId: uuid(),
    version: text(),
    number: integer(),
    state: text().default("open"),
    environmentName: text(),
    environmentUrl: text(),
    environmentNote: text().default(""),
    repository: text(),
    commit: text(),
    startsOn: date(),
    endsOn: date(),
    groups: json<CampaignGroup[]>(),
    openedBy: person().optional(),
    openedAt: timestamp(),
    frozenAt: timestamp().optional(),
  },
  {
    indexes: [
      { columns: ["organizationId", "projectId", "number"], unique: true },
      { columns: ["organizationId", "projectId", "version"] },
    ],
    checks: [{ column: "state", oneOf: CAMPAIGN_STATES }],
  },
);
