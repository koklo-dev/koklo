import { WindowSidebarSection } from "@koklo/shell";
import type { VersionsList } from "./list.ts";
import { type Messages, stateWord } from "./parts.tsx";
import { LATER_ROUTE, type Place, versionRoute } from "./routes.ts";

/**
 * The window's sidebar under `Toutes les versions` (board FinParToutes): "Versions", one line per version with its state
 * in words, then "Plus tard" with the count of ideas without a version. Every line opens its page.
 */
export function VersionsSidebar({
  list,
  place,
  onNavigate,
  m,
}: {
  list: VersionsList | undefined;
  place: Place;
  onNavigate(path: string): void;
  m: Messages;
}) {
  // `/` shows the version the desktop follows (KO-603).
  const shown =
    place.page === "version"
      ? (place.number ?? list?.followed ?? list?.versions.find((line) => line.current)?.number)
      : undefined;
  return (
    <WindowSidebarSection
      label={m["versions.sidebar.versions"]()}
      entries={
        list
          ? [
              ...list.versions.map((version) => ({
                id: version.number,
                label: m["versions.trail.version"]({ version: version.number }),
                count: stateWord(m, version.state, list.client),
                current: version.number === shown,
                onSelect: () => onNavigate(versionRoute(version.number)),
              })),
              {
                id: "later",
                label: m["versions.sidebar.later"](),
                count: m["versions.sidebar.ideas"]({ count: list.later }),
                current: place.page === "later",
                onSelect: () => onNavigate(LATER_ROUTE),
              },
            ]
          : []
      }
    />
  );
}
