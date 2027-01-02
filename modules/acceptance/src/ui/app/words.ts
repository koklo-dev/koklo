import type { Player } from "../../domain/campaign.ts";
import type { Messages } from "./acceptance-screen.tsx";

/** The client as the pages name her: her first name, else "the client". */
export const clientName = (m: Messages, client: string | null): string =>
  client ?? m["acceptance.client.word"]();

/** `Automatique et Marie`, `Équipe et Marie`, `Automatique, l’équipe et Marie`: who plays a group's checks. */
export function playersLabel(
  m: Messages,
  players: readonly Player[],
  client: string | null,
): string {
  const words = players.map((player, index) => {
    if (player === "ci") return m["acceptance.player.ci"]();
    if (player === "team") {
      return index === 0 ? m["acceptance.player.team"]() : m["acceptance.player.teamAfter"]();
    }
    return clientName(m, client);
  });
  const [first = "", second = "", third = ""] = words;
  if (words.length >= 3) return m["acceptance.player.three"]({ first, second, third });
  if (words.length === 2) return m["acceptance.player.two"]({ first, second });
  return first;
}

/** The colour a result is said in: green when it passes, red when it fails, the text's colour otherwise. */
export function toneOf(state: "passed" | "failed" | "other"): string {
  if (state === "passed") return "var(--ko-green-text)";
  if (state === "failed") return "var(--ko-red-text)";
  return "var(--ko-text)";
}

/** The pager's words, shared by the journeys and a group's checks. */
export const pagerLabels = (m: Messages) => ({
  navigation: m["acceptance.table.pages"](),
  previous: m["acceptance.table.previous"](),
  next: m["acceptance.table.next"](),
  page: (page: number) => m["acceptance.table.page"]({ page }),
});
