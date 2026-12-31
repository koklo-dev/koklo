import type { SidebarSectionProps } from "@koklo/kit";
import { WindowSidebarSection } from "@koklo/shell";
import { useFormat } from "@koklo/ui";
import { useMemo } from "react";
import { CLIENT_HOME, CLIENT_SCREENS } from "../../domain/address.ts";
import { CLIENT_STATES, messagesFor } from "./parts.ts";
import { useClientScreens } from "./use-client-screens.ts";
import { useClientSystem } from "./use-client-system.ts";

/**
 * "À quoi il ressemble" in her "Votre projet" sidebar (KO-703, the sprint's decision): "La charte" with where it stands
 * in a word ("à valider", "validée", "changement") once the team sent it to her, then `Les écrans` with their count once
 * the team validated their list (KO-710, board FinMarieEcrans), whatever page the window shows. Nothing while neither
 * is there, or while they are read.
 */
export default function ClientSystemSidebar({ path, navigate }: SidebarSectionProps) {
  const format = useFormat();
  const m = useMemo(() => messagesFor(format.locale), [format.locale]);
  const { load } = useClientSystem();
  const screens = useClientScreens().load;
  const here = path.split("?")[0] ?? "";
  const state = load.phase === "ready" ? load.read.state : null;
  const shared = screens.phase === "ready" && screens.read.shared ? screens.read : null;
  const entries = [
    ...(state
      ? [
          {
            id: "design-system",
            label: m["design.client.system"](),
            icon: "palette",
            count: m[CLIENT_STATES[state].short](),
            current: here === CLIENT_HOME,
            onSelect: () => navigate(CLIENT_HOME),
          },
        ]
      : []),
    ...(shared
      ? [
          {
            id: "design-screens",
            label: m["design.clientScreens.title"](),
            icon: "design_services",
            count: shared.counts.total,
            current: here === CLIENT_SCREENS || here.startsWith(`${CLIENT_SCREENS}/`),
            onSelect: () => navigate(CLIENT_SCREENS),
          },
        ]
      : []),
  ];
  if (entries.length === 0) return null;
  return <WindowSidebarSection label={m["design.client.group"]()} entries={entries} />;
}
