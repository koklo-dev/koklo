import type { SidebarSectionProps } from "@koklo/kit";
import { WindowSidebarSection } from "@koklo/shell";
import { useFormat } from "@koklo/ui";
import { useMemo } from "react";
import { CLIENT_HOME } from "../../domain/address.ts";
import { CLIENT_STATES, messagesFor } from "./parts.ts";
import { useClientSystem } from "./use-client-system.ts";

/**
 * "À quoi il ressemble" in her "Votre projet" sidebar (KO-703, the sprint's decision): "La charte" with where it stands
 * in a word ("à valider", "validée", "changement"), whatever page the window shows. Nothing while it is not read, or
 * until the team sent it to her. Her screens (KO-710) join this section.
 */
export default function ClientSystemSidebar({ path, navigate }: SidebarSectionProps) {
  const format = useFormat();
  const m = useMemo(() => messagesFor(format.locale), [format.locale]);
  const { load } = useClientSystem();
  if (load.phase !== "ready" || load.read.state === null) return null;
  const state = load.read.state;
  return (
    <WindowSidebarSection
      label={m["design.client.group"]()}
      entries={[
        {
          id: "design-system",
          label: m["design.client.system"](),
          icon: "palette",
          count: m[CLIENT_STATES[state].short](),
          current: (path.split("?")[0] ?? "") === CLIENT_HOME,
          onSelect: () => navigate(CLIENT_HOME),
        },
      ]}
    />
  );
}
