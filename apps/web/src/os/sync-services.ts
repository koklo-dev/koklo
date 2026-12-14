import type { SyncStatus } from "@koklo/contract";
import type { ShellSync } from "@koklo/shell";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { orpc } from "../lib/api.ts";

/** The last commit's page on GitHub, once everything is committed. */
const commitUrlOf = (status: SyncStatus) =>
  status.committedSha
    ? `https://github.com/${status.repo.owner}/${status.repo.name}/commit/${status.committedSha}`
    : undefined;

/**
 * The open project's sync, for the shell's top bar (KO-019): `sync.status`, kept fresh by the event stream
 * (`useProjectEvents`), and `sync.retry`; "Show" opens `conflictsApp`, whose window settles them.
 */
export function useProjectSync(
  projectId: string | undefined,
  conflictsApp: string,
): ShellSync | undefined {
  const { data } = useQuery({
    ...orpc.sync.status.queryOptions({ input: { projectId: projectId ?? "" } }),
    enabled: projectId !== undefined,
  });
  const retry = useMutation(orpc.sync.retry.mutationOptions());
  const { mutate } = retry;
  return useMemo(() => {
    if (!projectId) return undefined;
    const status = data && { ...data, commitUrl: commitUrlOf(data) };
    return { status, onRetry: () => mutate({ projectId }), conflictsApp };
  }, [projectId, data, mutate, conflictsApp]);
}
