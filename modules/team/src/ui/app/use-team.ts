import { useModuleHost } from "@koklo/shell";
import { useCallback, useEffect, useState } from "react";
import type { RoleInfo, TeamData } from "../../domain/team.ts";

export type Load<Data> =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | { readonly phase: "ready"; readonly data: Data };

/** Runs a read of the platform and runs it again on "Try again" or after a change; the list stays while it reloads. */
function useRead<Data>(operation: string): { load: Load<Data>; reload(): void } {
  const host = useModuleHost();
  const [load, setLoad] = useState<Load<Data>>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` only re-runs the read
  useEffect(() => {
    let live = true;
    host.call<Data>(operation, {}).then(
      (data) => live && setLoad({ phase: "ready", data }),
      () => live && setLoad((before) => (before.phase === "ready" ? before : { phase: "failed" })),
    );
    return () => {
      live = false;
    };
  }, [host, operation, attempt]);
  const reload = useCallback(() => {
    setLoad((before) => (before.phase === "failed" ? { phase: "loading" } : before));
    setAttempt((count) => count + 1);
  }, []);
  return { load, reload };
}

/** The organization's people and invitations (`team.members`). */
export const useTeam = () => useRead<TeamData>("team.members");

/** The six roles and what each can do (`team.roles`). */
export function useRoles() {
  const { load, reload } = useRead<{ roles: RoleInfo[] }>("team.roles");
  return { load, reload };
}
