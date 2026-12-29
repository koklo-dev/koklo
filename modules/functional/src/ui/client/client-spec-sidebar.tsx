import type { SidebarSectionProps } from "@koklo/kit";
import { WindowSidebarSection } from "@koklo/shell";
import { useFormat } from "@koklo/ui";
import { useMemo } from "react";
import { CLIENT_CHANGES, CLIENT_HOME, clientGroupRoute, clientPlaceOf } from "./address.ts";
import { CLIENT_STATES, messagesFor } from "./parts.tsx";
import { useClientSpec } from "./use-client-spec.ts";

/** The group open in the window, from its path (`/functional/agenda/2` is in `agenda`). */
const groupOfPath = (path: string): string | undefined => {
  const [, root, group] = (path.split("?")[0] ?? "").split("/");
  if (`/${root}` !== CLIENT_HOME || !group) return undefined;
  try {
    return decodeURIComponent(group);
  } catch {
    return undefined;
  }
};

/**
 * "Ce que fera votre site" in her "Votre projet" sidebar (KO-507, boards FinMarieValider…): the groups of the version
 * with their state in a word ("validé", "à valider", "changement"), whatever page the window shows. Above it, once a
 * version is handed to her after a signed one, "Ce qui change" with how many changes wait for her (KO-608, board
 * FinMarieCeQuiChange). Nothing while the spec is not read, or no version was handed to her.
 */
export default function ClientSpecSidebar({ path, navigate }: SidebarSectionProps) {
  const format = useFormat();
  const m = useMemo(() => messagesFor(format.locale), [format.locale]);
  const { load } = useClientSpec();
  if (load.phase !== "ready" || load.spec.version === null) return null;
  const open = groupOfPath(path);
  const changes = load.spec.whatChanges;
  const waiting = changes ? changes.total - changes.validated : 0;
  return (
    <>
      {changes ? (
        <WindowSidebarSection
          label={m["functional.changes.title"]()}
          hideLabel
          entries={[
            {
              id: "changes",
              label: m["functional.changes.title"](),
              icon: "difference",
              ...(waiting > 0 ? { count: waiting } : {}),
              current: clientPlaceOf(path, {}).changes === true,
              onSelect: () => navigate(CLIENT_CHANGES),
            },
          ]}
        />
      ) : null}
      <WindowSidebarSection
        label={m["functional.client.group"]()}
        entries={load.spec.groups.map((group) => ({
          id: group.id,
          label: group.title,
          count: m[CLIENT_STATES[group.state].short](),
          current: group.id === open,
          onSelect: () => navigate(clientGroupRoute(group.id)),
        }))}
      />
    </>
  );
}
