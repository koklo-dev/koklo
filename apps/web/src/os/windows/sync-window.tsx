import { ConflictList, type ShellConflict } from "@koklo/shell";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../../lib/api.ts";
import { useDesktop } from "../desktop-context.tsx";

/** A spec item's title, for the conflict's heading: the Functional app's items keep it in `titre`. */
const titleOf = (data: Readonly<Record<string, unknown>> | null) =>
  typeof data?.titre === "string" ? data.titre : undefined;

/** The open project's conflicts, settled in the shell's list (KO-019) through `conflicts.resolve`. */
function Conflicts({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const { data = [] } = useQuery(orpc.conflicts.list.queryOptions({ input: { projectId } }));
  const resolve = useMutation(
    orpc.conflicts.resolve.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const conflicts = data.map(
    (conflict): ShellConflict => ({
      ...conflict,
      title: titleOf(conflict.ours) ?? titleOf(conflict.theirs),
    }),
  );
  return (
    <ConflictList
      conflicts={conflicts}
      resolving={resolve.isPending}
      onResolve={(conflict, choice) =>
        resolve.mutate({ projectId, conflictId: conflict.id, choice })
      }
    />
  );
}

export default function SyncWindow() {
  const { projectId } = useDesktop();
  return projectId ? <Conflicts projectId={projectId} /> : null;
}
