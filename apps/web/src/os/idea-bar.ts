import type { AnyModule } from "@koklo/kit";
import type { ShellAppInfo } from "@koklo/shell";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { callOperation } from "../lib/api.ts";

const IDEA = "idea";

/**
 * What the Idea's left bar leaves out for the person (KO-203). The server decides what each reader is given
 * (`idea.get`): the client side gets the published pages only, so the bar lists those and nothing else, the need
 * always staying as the window's first page. The agency's roles can write the idea and see every page.
 */
export function useIdeaBar(
  projectId: string | undefined,
  modules: readonly AnyModule[],
): Record<string, ShellAppInfo> | undefined {
  const present = modules.some((module) => module.id === IDEA);
  const read = useQuery({
    queryKey: ["idea-sections", projectId],
    queryFn: () =>
      callOperation<{ pages: { id: string }[]; canWrite: boolean }>("idea.get", { projectId }),
    enabled: projectId !== undefined && present,
  });
  const sidebar = modules.find((module) => module.id === IDEA)?.apps?.[0]?.sidebar;
  return useMemo(() => {
    if (!read.data || read.data.canWrite || !sidebar) return undefined;
    const given = new Set(read.data.pages.map((page) => page.id));
    const hidden = sidebar
      .map((item) => item.id)
      .filter((id) => !given.has(id) && id !== sidebar[0]?.id);
    return { [IDEA]: { hidden } };
  }, [read.data, sidebar]);
}
