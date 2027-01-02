import { readOf, useModuleHost } from "@koklo/shell";
import { useCallback, useEffect, useRef, useState } from "react";

export type PageRead<Data> =
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; readonly key?: string | undefined }
  | { readonly kind: "read"; readonly data: Data };

/**
 * A page's own read (`acceptance.group`, `acceptance.feature`) for the version the desktop follows, read again when
 * something of the acceptance changed (KO-1280: only Acceptance's queries); what was read stays when a later read fails.
 * `failed` carries the refusal's key (`acceptance.error.noGroup`).
 */
export function usePageRead<Data>(
  operation: string,
  input: Readonly<Record<string, string | boolean>>,
) {
  const host = useModuleHost();
  const { projectId, onChanged, errorOf, version } = host;
  const read = readOf(host);
  const [state, setState] = useState<PageRead<Data>>({ kind: "loading" });
  const latest = useRef(0);
  const asked = JSON.stringify(input);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<Data>(operation, {
      projectId,
      ...(version ? { versionId: version } : {}),
      ...(JSON.parse(asked) as Record<string, string | boolean>),
    }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      (error: unknown) => {
        if (mine !== latest.current) return;
        const key = errorOf(error)?.key;
        setState((before) => (before.kind === "read" ? before : { kind: "failed", key }));
      },
    );
  }, [read, errorOf, projectId, version, operation, asked]);
  useEffect(() => {
    setState({ kind: "loading" });
    reload();
  }, [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, setState, reload };
}
