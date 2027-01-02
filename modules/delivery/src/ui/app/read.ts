import { readOf, useModuleHost } from "@koklo/shell";
import { useCallback, useEffect, useRef, useState } from "react";

export type PageRead<Data> =
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; readonly key?: string | undefined }
  | { readonly kind: "read"; readonly data: Data };

/**
 * One of Delivery's reads for the open project (`delivery.overview`, `delivery.goLive`), shared with the other windows
 * (KO-1280), read again when something of the delivery changed; what was read stays when a later read fails. `failed`
 * carries the refusal's key.
 */
export function useDeliveryRead<Data>(
  operation: string,
  input: Readonly<Record<string, string | number | boolean | undefined>>,
) {
  const host = useModuleHost();
  const { projectId, onChanged, errorOf } = host;
  const read = readOf(host);
  const [state, setState] = useState<PageRead<Data>>({ kind: "loading" });
  const latest = useRef(0);
  const asked = JSON.stringify(input);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<Data>(operation, { projectId, ...(JSON.parse(asked) as Record<string, unknown>) }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      (error: unknown) => {
        if (mine !== latest.current) return;
        const key = errorOf(error)?.key;
        setState((before) => (before.kind === "read" ? before : { kind: "failed", key }));
      },
    );
  }, [read, errorOf, projectId, operation, asked]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}
