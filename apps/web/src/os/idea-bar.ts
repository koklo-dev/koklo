import type { AnyModule } from "@koklo/kit";
import type { ShellAppInfo } from "@koklo/shell";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { callOperation } from "../lib/api.ts";
import { useMessages } from "../lib/i18n.tsx";
import { ideaSectionsKey } from "../lib/idea-sections.ts";

const IDEA = "idea";

/**
 * What the Idea's left bar leaves out for the person (KO-203). The server decides what each reader is given
 * (`idea.get`): the client side gets the published pages only, so the bar lists those and nothing else, the need
 * always staying as the window's first page. The agency's roles can write the idea and see every page: they are
 * known from their permissions, so their bar costs no read.
 */
export function useIdeaBar(
  projectId: string | undefined,
  modules: readonly AnyModule[],
  /** Whether the person writes the idea (the team): their bar is the manifest's as it is. */
  canWrite: boolean,
): Record<string, ShellAppInfo> | undefined {
  const m = useMessages();
  const present = modules.some((module) => module.id === IDEA);
  const read = useQuery({
    queryKey: ideaSectionsKey(projectId),
    queryFn: () => callOperation<{ pages: { id: string }[] }>("idea.get", { projectId }),
    enabled: projectId !== undefined && present && !canWrite,
  });
  const sidebar = modules.find((module) => module.id === IDEA)?.apps?.[0]?.sidebar;
  const group = m["web.ideaBar.clientGroup"]();
  return useMemo(() => {
    if (canWrite || !sidebar) return undefined;
    // Until the answer is there, the client side sees the need only: nothing is shown that was not given.
    const given = new Set((read.data?.pages ?? []).map((page) => page.id));
    const hidden = sidebar
      .map((item) => item.id)
      .filter((id) => !given.has(id) && id !== sidebar[0]?.id);
    return { [IDEA]: { hidden, group, groupIcon: "lightbulb" } };
  }, [canWrite, read.data, sidebar, group]);
}
