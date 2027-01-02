import { readOf, useModuleHost } from "@koklo/shell";
import { useCallback, useEffect, useRef, useState } from "react";
import type { VersionState } from "../../domain/page.ts";

/** A version as `versions.list` gives it (KO-601), with what it holds. */
export interface VersionLine {
  readonly id: string;
  /** `0.1.0`. */
  readonly number: string;
  readonly title: string;
  readonly goal: string;
  readonly state: VersionState;
  readonly current: boolean;
  readonly createdAt: string;
  readonly content: {
    /** Elements planned for this version alone. */
    readonly planned: number;
    /** Features of its content: planned for it or a lower version, not retired. */
    readonly features: number;
    /** Deliverables frozen for it: once there is one, the version is framed. */
    readonly deliverables: number;
  };
}

/** What `versions.list` gives (`core/platform`'s spec; a module reads it over the screen's door). */
export interface VersionsList {
  readonly versions: readonly VersionLine[];
  /** Elements planned for no version: "Plus tard". */
  readonly later: number;
  /** The number Koklo proposes for a new version, `0.4.0`. */
  readonly proposed: string;
  /** The first name of the client who validates; null when the project has none. */
  readonly client: string | null;
  readonly canManage: boolean;
  /** The version the person's desktop follows (KO-603); null for a project with no version. */
  readonly followed: string | null;
}

/**
 * The project's versions, for the window's sidebar and `Toutes les versions`: read again when something changed here or
 * elsewhere (a version opened, submitted, a deliverable frozen); what was read stays meanwhile.
 */
export function useVersionsList() {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  // Shared with the other windows reading the same after a change (KO-1280).
  const read = readOf(host);
  const [list, setList] = useState<VersionsList>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    read<VersionsList>("versions.list", { projectId }).then(
      (read) => mine === latest.current && setList(read),
      () => mine === latest.current && setFailed(true),
    );
  }, [read, projectId]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { list, failed, reload };
}
