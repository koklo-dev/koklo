import { bindMessages, DELIVERABLE_LOOKS } from "@koklo/kit";
import {
  type AppWindowProps,
  useModuleHost,
  WindowBreadcrumb,
  type WindowCrumb,
  WindowSidebarSection,
} from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { opensPage, REVIEW_DELIVERABLES } from "../../domain/cards.ts";
import { reviewMessages } from "../../messages.ts";
import type { ReviewOverview } from "../../operations/overview.ts";
import { deliverableOf, deliverableRoute, HOME } from "./address.ts";
import { DeliverablePage } from "./deliverable.tsx";
import { ReviewHome } from "./home.tsx";
import { nameOf } from "./labels.ts";
import { PAGE } from "./styles.ts";

/**
 * What the Review waits on, read again when the window shows another page or something changed. What was read stays on
 * screen meanwhile.
 */
function useOverview(path: string) {
  const { projectId, call, onChanged } = useModuleHost();
  const [overview, setOverview] = useState<ReviewOverview>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    call<ReviewOverview>("review.overview", { projectId }).then(
      (read) => mine === latest.current && setOverview(read),
      () => mine === latest.current && setFailed(true),
    );
  }, [call, projectId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page reads again
  useEffect(() => reload(), [reload, path]);
  // A proposal was reviewed, a deliverable frozen or set aside, here or elsewhere.
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { overview, failed, reload };
}

/**
 * The window of the Review (KO-501): the deliverables in its sidebar with what each one has to review, the trail in its
 * title bar; on the right the home's cards or a deliverable's page.
 */
export default function ReviewScreen({ path, params, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(reviewMessages, locale), [locale]);
  const { overview, failed, reload } = useOverview(path);
  const asked = deliverableOf(params.deliverable);
  const line = overview?.deliverables.find((item) => item.id === asked);
  // A deliverable that opens nothing (typed by hand, or no longer in the review) shows the home.
  const shown = asked && line && opensPage(line) ? asked : undefined;
  const trail: WindowCrumb[] = [
    { id: "review", label: m["review.home.title"](), onSelect: () => navigate(HOME) },
    ...(shown ? [{ id: "deliverable", label: nameOf(m, shown) }] : []),
  ];
  const sidebar = (
    <WindowSidebarSection
      label={m["review.sidebar.deliverables"]()}
      entries={REVIEW_DELIVERABLES.map((id) => {
        const item = overview?.deliverables.find((found) => found.id === id);
        return {
          id,
          label: nameOf(m, id),
          icon: DELIVERABLE_LOOKS[id].icon,
          ...(item && !item.dismissed && item.toReview > 0 ? { count: item.toReview } : {}),
          current: id === shown,
          disabled: !item || !opensPage(item),
          onSelect: () => navigate(deliverableRoute(id)),
        };
      })}
    />
  );
  const alert = failed ? (
    <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span>{m["review.load.failed"]()}</span>
      <Button size="sm" onClick={reload}>
        {m["review.load.retry"]()}
      </Button>
    </div>
  ) : null;
  if (!overview) {
    return (
      <>
        <WindowBreadcrumb label={m["review.trail.label"]()} items={trail} />
        {sidebar}
        <div style={PAGE}>{alert ?? <SkeletonList label={m["review.load.loading"]()} />}</div>
      </>
    );
  }
  return (
    <>
      <WindowBreadcrumb label={m["review.trail.label"]()} items={trail} />
      {sidebar}
      {/* Read again and failed: what was read stays, with the failure above it. */}
      {alert ? <div style={{ padding: "12px 40px 0" }}>{alert}</div> : null}
      {shown && line ? (
        <DeliverablePage id={shown} line={line} onBack={() => navigate(HOME)} m={m} />
      ) : (
        <ReviewHome overview={overview} onOpen={(id) => navigate(deliverableRoute(id))} m={m} />
      )}
    </>
  );
}
