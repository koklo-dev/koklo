import { bindMessages } from "@koklo/kit";
import { type FolderItem, FolderView, readOf, useModuleHost, useShell } from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DELIVERABLE_LOOKS,
  type DeliverableState,
  type FramingDeliverable,
} from "../../domain/deliverables.ts";
import { framingMessages } from "../../messages.ts";
import type { FramingOverview } from "../../operations/overview.ts";

type Messages = ReturnType<typeof bindMessages<typeof framingMessages>>;

type Load =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | { readonly phase: "ready"; readonly data: FramingOverview };

const VERSION_LINES = {
  ideas: "framing.version.ideas",
  framing: "framing.version.framing",
  with_client: "framing.version.withClient",
  changes_requested: "framing.version.changesRequested",
  validated: "framing.version.validated",
  construction: "framing.version.construction",
  acceptance: "framing.version.acceptance",
  delivered: "framing.version.delivered",
} as const;

const STATES: Readonly<
  Record<DeliverableState, { readonly key: string; readonly tone: FolderItem["tone"] }>
> = {
  todo: { key: "framing.state.todo", tone: "muted" },
  in_progress: { key: "framing.state.inProgress", tone: "text" },
  frozen: { key: "framing.state.frozen", tone: "green" },
  dismissed: { key: "framing.state.dismissed", tone: "muted" },
};

/** The app a deliverable opens: its own module's when the instance has it, else the window that says what it will hold. */
const appsOf = (id: FramingDeliverable): readonly string[] =>
  // The Functional spec: the `functional` module (KO-403), else the minimal Functional app of v0.1.0. The others: the
  // module named after the deliverable, whose app has its id (Versions KO-506, the Design KO-701, Data KO-1304).
  id === "functional" ? ["functional", "features", "framing.functional"] : [id, `framing.${id}`];

/** The Review app (KO-501), where Koklo's proposals are reviewed. */
const REVIEW_APP = "review";

/**
 * Each deliverable's line. `review`: the person has the Review app, so while Koklo's proposals wait, Koklo suggests it
 * under the Functional spec (KO-504).
 */
function itemsOf(m: Messages, data: FramingOverview, review: boolean): FolderItem[] {
  const version = data.version.number;
  const text = (key: string) =>
    (m[key as keyof Messages] as (input: object) => string)({ version });
  return data.deliverables.map(({ id, state, suggested }) => {
    const base = {
      id,
      name: text(`framing.deliverable.${id}`),
      ...DELIVERABLE_LOOKS[id],
      apps: appsOf(id),
    };
    if (id === "versions" && state !== "dismissed") {
      const stage = VERSION_LINES[data.version.state as keyof typeof VERSION_LINES];
      return {
        ...base,
        line: text(data.submittable ? "framing.version.toSubmit" : stage),
        tone: "muted" as const,
      };
    }
    if (id === "functional" && review && data.toReview > 0 && state === "in_progress")
      return { ...base, line: text("framing.state.review"), tone: "koklo" as const };
    if (suggested)
      return { ...base, line: text("framing.state.suggested"), tone: "koklo" as const };
    return { ...base, line: text(STATES[state].key), tone: STATES[state].tone };
  });
}

/** The Framing folder of the current version (boards FinCadrageDossier, FinCadrageDossierFin). */
export default function FramingFolder() {
  const host = useModuleHost();
  const { hasApp } = useShell();
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(framingMessages, locale), [locale]);
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const { projectId } = host;
  // The desktop and the Review read the same overview: one read for all of them (KO-1280).
  const shared = readOf(host);
  const read = useCallback(() => {
    let live = true;
    setLoad({ phase: "loading" });
    shared<FramingOverview>("framing.overview", { projectId }).then(
      (data) => live && setLoad({ phase: "ready", data }),
      () => live && setLoad({ phase: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [shared, projectId]);
  useEffect(() => read(), [read]);
  // Someone froze or set aside a deliverable: read again, keeping what is shown meanwhile.
  useEffect(
    () =>
      host.onChanged?.(() => {
        shared<FramingOverview>("framing.overview", { projectId }).then(
          (data) => setLoad({ phase: "ready", data }),
          () => undefined,
        );
      }),
    [host.onChanged, shared, projectId],
  );

  if (load.phase === "loading")
    return (
      <FolderView title={m["framing.app.title"]()}>
        <SkeletonList label={m["framing.load.loading"]()} />
      </FolderView>
    );
  if (load.phase === "failed")
    return (
      <FolderView title={m["framing.app.title"]()}>
        <p role="alert">{m["framing.load.failed"]()}</p>
        <Button onClick={() => read()}>{m["framing.load.retry"]()}</Button>
      </FolderView>
    );
  const version = load.data.version.number;
  return (
    <FolderView
      title={m["framing.folder.title"]({ version })}
      items={itemsOf(m, load.data, hasApp(REVIEW_APP))}
      footer={m["framing.folder.footer"]({ version })}
    />
  );
}
