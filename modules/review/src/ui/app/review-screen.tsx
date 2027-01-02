import { bindMessages, DELIVERABLE_LOOKS, type ReviewGroups } from "@koklo/kit";
import {
  type AppWindowProps,
  readOf,
  useKokloPage,
  useModuleHost,
  useShell,
  WindowBreadcrumb,
  type WindowCrumb,
  type WindowKokloPage,
  WindowSidebarSection,
} from "@koklo/shell";
import { SkeletonList, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { opensPage, REVIEW_DELIVERABLES } from "../../domain/cards.ts";
import { reviewMessages } from "../../messages.ts";
import type { ReviewOverview } from "../../operations/overview.ts";
import {
  deliverableOf,
  deliverableRoute,
  groupRoute,
  HOME,
  proposalRoute,
  readAddress,
  withAddress,
} from "./address.ts";
import { DeliverablePage } from "./deliverable.tsx";
import { GroupPage } from "./group.tsx";
import { ReviewHome } from "./home.tsx";
import { nameOf, shownId } from "./labels.ts";
import { LoadFailed, type ReviewItem, ReviewSearch } from "./parts.tsx";
import { type Decided, ProposalPage } from "./proposal.tsx";
import { PAGE } from "./styles.ts";

/**
 * What the Review waits on, read again when the window shows another page or something changed. What was read stays on
 * screen meanwhile.
 */
function useOverview(path: string) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  // Shared with the other windows reading the same after a change (KO-1280).
  const shared = readOf(host);
  const [overview, setOverview] = useState<ReviewOverview>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    shared<ReviewOverview>("review.overview", { projectId }).then(
      (read) => mine === latest.current && setOverview(read),
      () => mine === latest.current && setFailed(true),
    );
  }, [shared, projectId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page reads again
  useEffect(() => reload(), [reload, path]);
  // A proposal was reviewed, a deliverable frozen or set aside, here or elsewhere.
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { overview, failed, reload };
}

interface GroupsRequest {
  readonly version: string;
  readonly group?: string;
  readonly query?: string;
  readonly page?: number;
}

/**
 * A deliverable's groups and the proposals asked for, from its module's operation (`functional.reviewGroups`), read
 * again when another group, page or search is asked or something changed. What was read stays, with what it was for.
 */
function useGroups(operation: string | null, request: GroupsRequest | null) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  // Shared with the other windows reading the same after a change (KO-1280).
  const shared = readOf(host);
  const [read, setRead] = useState<{ review: ReviewGroups; for: string }>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const key = operation && request ? JSON.stringify([operation, request]) : null;
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    if (!key) return;
    const [op, asked] = JSON.parse(key) as [string, GroupsRequest];
    setFailed(false);
    shared<ReviewGroups>(op, { projectId, ...asked }).then(
      (review) => mine === latest.current && setRead({ review, for: key }),
      () => mine === latest.current && setFailed(true),
    );
  }, [shared, projectId, key]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { review: read?.review, current: read?.for === key, failed, reload };
}

/**
 * What the Review tells Koklo beside it (KO-505): the page's title, and the ids of the deliverable, group and proposal
 * shown, named as the deliverable's review operations name them, so Koklo reads the very proposals and their reasons.
 */
export function pageForKoklo(shown: {
  readonly home: string;
  readonly deliverable: { readonly id: string; readonly title: string } | undefined;
  readonly group: { readonly id: string; readonly title: string | undefined } | undefined;
  readonly proposal: string | undefined;
  readonly version: string;
}): WindowKokloPage {
  const { deliverable, group, proposal, version } = shown;
  if (!deliverable) return { title: shown.home };
  return {
    title: proposal ?? group?.title ?? deliverable.title,
    subject: {
      deliverable: deliverable.id,
      ...(group ? { group: group.id } : {}),
      ...(proposal ? { proposal } : {}),
      ...(version ? { version } : {}),
    },
  };
}

/** Time to wait after the last key before searching. */
const DEBOUNCE = 200;

/**
 * The words in the search field, and the window's address that follows them once the typing pauses; an address
 * changed elsewhere (the back button, another page) fills the field again.
 */
function useSearchField(path: string, navigate: AppWindowProps["navigate"]) {
  const address = readAddress(path);
  const route = path.split("?")[0] ?? HOME;
  const [field, setField] = useState({ typed: address.query, from: address.query, route });
  // Another page, or the same page with other words, drops what was still being typed.
  if (address.query !== field.from || route !== field.route) {
    setField({ typed: address.query, from: address.query, route });
  }
  const focus = useRef(false);
  const words = field.typed.trim();
  const write = useRef((_: string) => {});
  write.current = (query: string) =>
    navigate(withAddress(route, { page: 1, query }), { replace: address.query !== "" });
  // biome-ignore lint/correctness/useExhaustiveDependencies: written when the words change, to the route shown then.
  useEffect(() => {
    if (words === address.query || field.route !== route) return;
    const timer = setTimeout(() => write.current(words), words === "" ? 0 : DEBOUNCE);
    return () => clearTimeout(timer);
  }, [words, route]);
  return {
    value: field.typed,
    focusOnMount: focus.current,
    onChange(typed: string) {
      focus.current = true;
      setField((current) => ({ ...current, typed }));
    },
  };
}

/**
 * The window of the Review (KO-501, KO-502): the deliverables in its sidebar with what each one has to review, and the
 * groups of the one shown under it; the trail in its title bar; on the right the home's cards, a deliverable's page or
 * one of its groups.
 */
export default function ReviewScreen({ path, params, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(reviewMessages, locale), [locale]);
  const host = useModuleHost();
  const { openApp, openPanel } = useShell();
  const { overview, failed, reload } = useOverview(path);
  const address = readAddress(path);
  const asked = deliverableOf(params.deliverable);
  const line = overview?.deliverables.find((item) => item.id === asked);
  // A deliverable that opens nothing (typed by hand, or no longer in the review) shows the home.
  const shown = asked && line && opensPage(line) ? asked : undefined;
  const version = overview?.version.number ?? "";
  const groups = useGroups(
    shown ? (line?.groups ?? null) : null,
    shown
      ? {
          version,
          ...(params.group ? { group: params.group } : {}),
          ...(address.query ? { query: address.query } : {}),
          ...(address.page > 1 ? { page: address.page } : {}),
        }
      : null,
  );
  const review = groups.review;
  // On a proposal's page, its group is the one it said it is in once read.
  const [proposalGroup, setProposalGroup] = useState<{ id: string; title: string; of: string }>();
  const onProposal = shown && params.proposal && line?.proposal ? params.proposal : undefined;
  const groupId =
    params.group ?? (onProposal && proposalGroup?.of === onProposal ? proposalGroup.id : undefined);
  const group = groupId ? review?.groups.find((item) => item.id === groupId) : undefined;
  const onRead = useCallback(
    (read: { id: string; title: string }) =>
      setProposalGroup({ ...read, of: params.proposal ?? "" }),
    [params.proposal],
  );
  // What a decision on a proposal said, for screen readers (the page moves on at once).
  const [announced, setAnnounced] = useState("");
  const field = useSearchField(path, navigate);
  const [accepting, setAccepting] = useState(false);
  const [said, setSaid] = useState<{ text: string; refused: boolean; group: string } | null>(null);
  // The module whose operations the page calls owns the app that opens the deliverable (`functional`).
  const module = line?.groups?.split(".")[0];

  useKokloPage(
    overview
      ? pageForKoklo({
          home: m["review.home.title"](),
          deliverable: shown ? { id: shown, title: nameOf(m, shown) } : undefined,
          group: groupId ? { id: groupId, title: group?.title } : undefined,
          proposal: onProposal,
          version,
        })
      : undefined,
  );

  const trail: WindowCrumb[] = [
    { id: "review", label: m["review.home.title"](), onSelect: () => navigate(HOME) },
    ...(shown
      ? [
          {
            id: "deliverable",
            label: nameOf(m, shown),
            ...(params.group || onProposal
              ? { onSelect: () => navigate(deliverableRoute(shown)) }
              : {}),
          },
        ]
      : []),
    ...(shown && group
      ? [
          {
            id: "group",
            label: group.title,
            ...(onProposal ? { onSelect: () => navigate(groupRoute(shown, group.id)) } : {}),
          },
        ]
      : []),
    ...(onProposal ? [{ id: "proposal", label: shownId(onProposal) }] : []),
  ];
  const sidebar = (
    <WindowSidebarSection
      label={m["review.sidebar.deliverables"]()}
      entries={REVIEW_DELIVERABLES.map((id) => {
        const item = overview?.deliverables.find((found) => found.id === id);
        const waiting = item && !item.dismissed && item.toReview > 0 ? item.toReview : undefined;
        return {
          id,
          label: nameOf(m, id),
          icon: DELIVERABLE_LOOKS[id].icon,
          ...(waiting === undefined ? {} : { count: waiting }),
          current: id === shown && !group && !onProposal,
          disabled: !item || !opensPage(item),
          onSelect: () => navigate(deliverableRoute(id)),
          // The groups of the deliverable shown, each with what it has to review, or "relu".
          ...(id === shown && review
            ? {
                children: review.groups.map((entry) => ({
                  id: entry.id,
                  label: entry.title,
                  count: entry.toReview > 0 ? entry.toReview : m["review.sidebar.reviewed"](),
                  current: entry.id === group?.id,
                  onSelect: () => navigate(groupRoute(id, entry.id)),
                })),
              }
            : {}),
        };
      })}
    />
  );
  const alert = failed ? <LoadFailed onRetry={reload} m={m} /> : null;
  if (!overview) {
    return (
      <>
        <WindowBreadcrumb label={m["review.trail.label"]()} items={trail} />
        {sidebar}
        <div style={PAGE}>{alert ?? <SkeletonList label={m["review.load.loading"]()} />}</div>
      </>
    );
  }
  const search = <ReviewSearch {...field} m={m} />;
  const clear = () => field.onChange("");
  const ask = () => openPanel("koklo");
  // A row opens the proposal's page when the module gives one (KO-503), else its own window.
  const openItem = (item: ReviewItem) =>
    shown && line?.proposal
      ? navigate(proposalRoute(shown, item.id))
      : module
        ? openApp(module, `/feature/${encodeURIComponent(item.id)}`)
        : undefined;
  const decided = (done: Decided) => {
    if (!shown) return;
    // A host that does not spread changes: this window reads its counts again itself.
    if (!host.changed) {
      reload();
      groups.reload();
    }
    if (done.next) {
      setAnnounced(done.text);
      navigate(proposalRoute(shown, done.next));
    } else {
      setSaid({ text: done.text, refused: false, group: done.group });
      navigate(groupRoute(shown, done.group));
    }
  };
  const accept = (id: string) => {
    if (!line?.acceptGroup) return;
    setAccepting(true);
    setSaid(null);
    host
      .call<{ accepted: number }>(line.acceptGroup, {
        projectId: host.projectId,
        group: id,
        version,
      })
      .then(
        (done) => {
          setSaid({
            text: m["review.group.accepted"]({ count: done.accepted }),
            refused: false,
            group: id,
          });
          // The counts move everywhere: this window at once, the Functional one and the desktop with the change's
          // events, which do not read again what this window has just read (KO-1280).
          host.changed?.();
          reload();
          groups.reload();
        },
        (error: unknown) => {
          setSaid({
            text: host.proposalErrorText(error) ?? m["review.group.failed"](),
            refused: true,
            group: id,
          });
          groups.reload();
        },
      )
      .finally(() => setAccepting(false));
  };
  const page = (route: string) => (next: number) =>
    navigate(withAddress(route, { page: next, query: address.query }));
  return (
    <>
      <WindowBreadcrumb label={m["review.trail.label"]()} items={trail} />
      {sidebar}
      {/* Read again and failed: what was read stays, with the failure above it. */}
      {alert ? <div style={{ padding: "12px 40px 0" }}>{alert}</div> : null}
      {announced ? (
        <p role="status" className="ko-visually-hidden">
          {announced}
        </p>
      ) : null}
      {onProposal && shown && line?.proposal ? (
        <ProposalPage
          key={onProposal}
          id={onProposal}
          version={version}
          operations={{
            read: line.proposal,
            accept: line.acceptProposal,
            dismiss: line.dismissProposal,
          }}
          onBack={(id) => navigate(id ? groupRoute(shown, id) : deliverableRoute(shown))}
          onOpen={(id) => navigate(proposalRoute(shown, id))}
          onDecided={decided}
          onRead={onRead}
          onEdit={(open) => openApp(open.app, open.path)}
          deliverable={nameOf(m, shown)}
          m={m}
        />
      ) : shown && params.group && !group && !groups.current && !groups.failed ? (
        <div style={PAGE}>
          <SkeletonList label={m["review.load.loading"]()} />
        </div>
      ) : shown && line && group && line.groups ? (
        <GroupPage
          key={group.id}
          group={group}
          review={review}
          loading={!groups.current}
          failed={groups.failed}
          onRetry={groups.reload}
          query={address.query}
          onClear={clear}
          onAsk={ask}
          onPage={page(groupRoute(shown, group.id))}
          onBack={() => navigate(deliverableRoute(shown))}
          back={m["review.group.back"]({ deliverable: nameOf(m, shown) })}
          onItem={openItem}
          onAccept={review?.canAccept && line.acceptGroup ? () => accept(group.id) : undefined}
          accepting={accepting}
          said={said?.group === group.id ? said : null}
          search={search}
          m={m}
        />
      ) : shown && line ? (
        <DeliverablePage
          id={shown}
          line={line}
          version={version}
          // What the words find is not shown before it is read; the groups read for another page are.
          review={groups.current || !address.query ? review : undefined}
          failed={groups.failed}
          onRetry={groups.reload}
          page={address.page}
          onPage={page(deliverableRoute(shown))}
          query={address.query}
          onClear={clear}
          onAsk={ask}
          onBack={() => navigate(HOME)}
          onGroup={(id) => navigate(groupRoute(shown, id))}
          onItem={openItem}
          onOpenDeliverable={module ? () => openApp(module) : undefined}
          search={search}
          m={m}
        />
      ) : (
        <ReviewHome overview={overview} onOpen={(id) => navigate(deliverableRoute(id))} m={m} />
      )}
    </>
  );
}
