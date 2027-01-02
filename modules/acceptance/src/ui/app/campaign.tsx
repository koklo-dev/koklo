import { useFormat } from "@koklo/ui";
import type { OverviewRead } from "../../operations/overview.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { H1, HEAD, LEAD } from "./styles.ts";

/** The first seven characters of a commit, as GitHub shows it (`a3f9c21`). */
export const shortCommit = (commit: string): string => commit.slice(0, 7);

/**
 * The campaign's overview (board FinRecette): `Recette de v0.1.0` and the campaign's line (its number, its test
 * environment, its commit and its days). What is left, the checks and the journeys come with KO-1004.
 */
export function CampaignPage({
  version,
  campaign,
  canManage,
  m,
}: {
  version: string;
  campaign: NonNullable<OverviewRead["campaign"]>;
  canManage: boolean;
  m: Messages;
}) {
  const format = useFormat();
  const day = (value: string) => format.calendarDate(value, { day: "numeric", month: "short" });
  return (
    <header style={HEAD}>
      <h1 style={H1}>{m["acceptance.overview.title"]({ version })}</h1>
      <p style={LEAD}>
        {m["acceptance.overview.lead"]({
          key: campaign.key,
          environment: campaign.environment.name,
          commit: shortCommit(campaign.commit),
          from: day(campaign.startsOn),
          to: day(campaign.endsOn),
        })}
      </p>
      {canManage ? null : <p style={LEAD}>{m["acceptance.overview.readOnly"]()}</p>}
    </header>
  );
}
