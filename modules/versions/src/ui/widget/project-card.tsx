import { bindMessages } from "@koklo/kit";
import { readOf, useModuleHost, useShell, type WidgetProps, WidgetTitle } from "@koklo/shell";
import { Button, Icon, Skeleton, useFormat } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { placeAmong, signed, type VersionState, type VersionStep } from "../../domain/page.ts";
import { versionsMessages } from "../../messages.ts";
import type { VersionPage } from "../../operations/specs.ts";
import type { VersionLine, VersionsList } from "../app/list.ts";

type Messages = ReturnType<typeof bindMessages<typeof versionsMessages>>;

/** The card's two columns: what the version stands at, and the box of the open versions (board FinParBureauV2). */
const TOP: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) minmax(0, 306px)",
  columnGap: 30,
  alignItems: "start",
};
const FIGURE: CSSProperties = {
  display: "flex",
  alignItems: "baseline",
  flexWrap: "wrap",
  gap: 12,
  margin: 0,
};
const BIG: CSSProperties = {
  fontSize: 56,
  lineHeight: "52px",
  fontWeight: 600,
  letterSpacing: "-0.03em",
  fontVariantNumeric: "tabular-nums",
};
const UNIT: CSSProperties = { fontSize: 20, fontWeight: 500 };
const SENTENCE: CSSProperties = {
  margin: "7px 0 0",
  fontSize: 15,
  lineHeight: "23px",
  color: "var(--ko-muted)",
};
/** The box of the open versions climbs beside the card's title, as the boards draw it. */
const BOX: CSSProperties = {
  boxSizing: "border-box",
  marginBlockStart: -34,
  padding: "0 8px 7px",
  borderRadius: 16,
  background: "var(--ko-chip)",
};
const BOX_HEAD: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  boxSizing: "border-box",
  blockSize: 43,
  paddingBlockStart: 5,
  paddingInline: 10,
  fontSize: 13,
  color: "var(--ko-muted)",
};
const ALL: CSSProperties = {
  border: 0,
  padding: 0,
  background: "transparent",
  color: "var(--ko-text)",
  font: "inherit",
  fontWeight: 500,
  cursor: "pointer",
  position: "relative",
  insetBlockStart: 1,
  marginInlineEnd: 2,
};
const ROWS: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  margin: 0,
  padding: 0,
  listStyle: "none",
};
const ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  inlineSize: "100%",
  blockSize: 34,
  padding: "2px 10px 0",
  border: 0,
  borderRadius: 10,
  background: "transparent",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 15,
  fontWeight: 500,
  cursor: "pointer",
};
const FOLLOWED: CSSProperties = {
  ...ROW,
  background: "var(--ko-raised)",
  fontWeight: 600,
  boxShadow: "0 1px 2px rgb(0 0 0 / 0.04)",
};
const ROW_STATE: CSSProperties = { fontSize: 13, fontWeight: 400, color: "var(--ko-muted)" };
const STEPS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
  gap: 8,
  margin: "23px 0 0",
  padding: 0,
  listStyle: "none",
};
const STEP: CSSProperties = { display: "flex", flexDirection: "column", minInlineSize: 0 };
const BAR: CSSProperties = { display: "block", blockSize: 6, borderRadius: 3 };
const STEP_NAME: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 5,
  marginBlockStart: 9,
  fontSize: 15,
  lineHeight: "20px",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};
const STEP_DETAIL: CSSProperties = {
  marginBlockStart: 10,
  fontSize: 13,
  lineHeight: "18px",
  minBlockSize: 18,
  paddingBlockEnd: 1,
  color: "var(--ko-muted)",
};

type StepState = "done" | "current" | "todo";

const BAR_COLORS = {
  done: "var(--ko-green)",
  current: "var(--ko-ink)",
  todo: "var(--ko-border)",
} as const;
const ICON_COLORS = {
  done: "var(--ko-green)",
  current: "var(--ko-text)",
  todo: "var(--ko-border-strong)",
} as const;
const STEP_ICONS = {
  done: "check_circle",
  current: "radio_button_checked",
  todo: "radio_button_unchecked",
} as const;
const STEP_WORDS = {
  idea: "versions.card.idea",
  framing: "versions.step.framing",
  validation: "versions.step.validation",
  construction: "versions.step.construction",
  acceptance: "versions.step.acceptance",
  delivery: "versions.step.delivery",
} as const satisfies Record<VersionStep | "idea", keyof Messages>;

const STATE_WORDS = {
  ideas: "versions.state.ideas",
  framing: "versions.state.framing",
  with_client: "versions.state.withClient",
  changes_requested: "versions.state.changesRequested",
  validated: "versions.state.validated",
  construction: "versions.state.construction",
  acceptance: "versions.state.acceptance",
  delivered: "versions.state.delivered",
} as const satisfies Record<VersionState, keyof Messages>;

/** The Acceptance app's id: the card reads its overview by that id (Versions does not depend on the module). */
const ACCEPTANCE_APP = "acceptance";

/** What the card reads of `acceptance.overview` while the followed version is in acceptance (KO-1012). */
export interface AcceptanceFacts {
  readonly version: { readonly number: string } | null;
  readonly tickets: { readonly done: number };
  readonly campaign: { readonly key: string } | null;
  readonly totals: { readonly passed: number; readonly total: number };
  readonly trials: { readonly played: number; readonly total: number };
  readonly returns: { readonly blocking: number };
  readonly client: string | null;
}

type CardRead = { list: VersionsList; page: VersionPage; acceptance: AcceptanceFacts | null };

/**
 * What the card reads: the versions and the followed one's page, read again after a change here or elsewhere; while
 * that version is in acceptance and the Acceptance app is on, its campaign (KO-1012), read with the very input of the
 * app's window so that both share one read.
 */
function useCard(acceptanceOn: boolean) {
  const host = useModuleHost();
  const { projectId, onChanged, version } = host;
  // Shared with the other windows reading the same after a change (KO-1280).
  const shared = readOf(host);
  const [read, setRead] = useState<CardRead | null>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    shared<VersionsList>("versions.list", { projectId })
      .then(async (list) => {
        const followed = list.followed ?? version;
        if (!followed) return null;
        const page = await shared<VersionPage>("versions.get", { projectId, version: followed });
        const acceptance =
          acceptanceOn && page.version.state === "acceptance"
            ? await shared<AcceptanceFacts>("acceptance.overview", {
                projectId,
                ...(version ? { versionId: version } : {}),
              }).then(
                (overview) =>
                  overview.version?.number === page.version.number && overview.campaign
                    ? overview
                    : null,
                () => null,
              )
            : null;
        return { list, page, acceptance };
      })
      .then(
        (next) => mine === latest.current && setRead(next),
        () => mine === latest.current && setFailed(true),
      );
  }, [shared, projectId, version, acceptanceOn]);
  useEffect(() => {
    reload();
    window.addEventListener("focus", reload);
    const stop = onChanged?.(reload);
    return () => {
      window.removeEventListener("focus", reload);
      stop?.();
    };
  }, [reload, onChanged]);
  return { read, failed, reload };
}

/** The big figure and its words: what the followed version stands at. */
function figureOf(
  page: VersionPage,
  line: VersionLine | undefined,
  m: Messages,
  acceptance: AcceptanceFacts | null,
) {
  // In acceptance, the checks passed (KO-1012, board FinBureauRecette: "90 vérifications passées sur 96").
  if (acceptance) {
    const { passed, total } = acceptance.totals;
    return { count: passed, unit: m["versions.card.checks"]({ passed, total }) };
  }
  if (signed(page.version.state)) {
    const count = line?.content.features ?? 0;
    return { count, unit: m["versions.card.features"]({ count }) };
  }
  if (page.framing.frozen > 0) {
    return {
      count: page.framing.frozen,
      unit: m["versions.card.frozen"]({ frozen: page.framing.frozen, total: page.framing.total }),
    };
  }
  const count = line?.content.planned ?? 0;
  return { count, unit: m["versions.card.toFrame"]({ count }) };
}

/**
 * Under a step while the version is in acceptance (board FinBureauRecette, KO-1012): when the client signed its
 * validation, the tickets done, the campaign; nothing otherwise.
 */
function acceptanceDetail(
  step: VersionStep,
  acceptance: AcceptanceFacts | null,
  page: VersionPage,
  m: Messages,
  format: ReturnType<typeof useFormat>,
): string {
  if (!acceptance) return "";
  if (step === "validation" && page.signature) {
    return m["versions.step.signedOn"]({
      date: format.date(page.signature.at, { day: "numeric", month: "short" }),
    });
  }
  if (step === "construction")
    return m["versions.step.ticketsDone"]({ count: acceptance.tickets.done });
  if (step === "acceptance" && acceptance.campaign) {
    return m["versions.step.campaign"]({ key: acceptance.campaign.key });
  }
  return "";
}

/** The blocking defects still open and the client's trials played (board FinBureauRecette, KO-1012). */
function acceptanceSentence(acceptance: AcceptanceFacts, m: Messages, fallback: string): string {
  const { blocking } = acceptance.returns;
  const { played, total } = acceptance.trials;
  return [
    blocking > 0 ? m["versions.card.blocking"]({ count: blocking }) : "",
    total > 0
      ? m["versions.card.trials"]({ client: acceptance.client ?? fallback, played, total })
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * The six steps of the followed version (boards FinParBureauV2, FinBureauCadrage): the idea, then the version's own five.
 * Under each, what it says now: where the version starts from, what is still to frame, who has it.
 */
function CardSteps({
  page,
  line,
  m,
  acceptance,
}: {
  page: VersionPage;
  line?: VersionLine;
  m: Messages;
  acceptance: AcceptanceFacts | null;
}) {
  const format = useFormat();
  const { below } = placeAmong(page.version.number, page.versions);
  const ideaDone = below !== null || page.project.ideaPublishedAt !== null;
  const ideaDetail = below
    ? m["versions.card.from"]({ version: below.number })
    : page.project.ideaPublishedAt
      ? m["versions.card.published"]({
          date: format.date(page.project.ideaPublishedAt, { day: "numeric", month: "short" }),
        })
      : "";
  const framingDetail = (state: StepState): string => {
    const { frozen, total, frozenAt } = page.framing;
    if (state === "done") {
      return frozenAt
        ? m["versions.step.framingDone"]({
            frozen,
            date: format.date(frozenAt, { day: "numeric", month: "short" }),
          })
        : "";
    }
    if (state !== "current") return "";
    return frozen > 0
      ? m["versions.card.framingProgress"]({ frozen, total })
      : m["versions.card.toFrameDetail"]({ count: line?.content.planned ?? 0 });
  };
  const client = page.client?.firstName ?? m["versions.client.fallbackName"]();
  const steps: { id: VersionStep | "idea"; state: StepState; detail: string }[] = [
    { id: "idea", state: ideaDone ? "done" : "current", detail: ideaDetail },
    ...page.steps.map((step) => ({
      id: step.id,
      state: !ideaDone && step.state === "current" ? ("todo" as const) : step.state,
      detail:
        step.id === "framing"
          ? framingDetail(step.state)
          : step.id === "validation" && step.state === "current"
            ? m["versions.step.withClient"]({ client })
            : acceptanceDetail(step.id, acceptance, page, m, format),
    })),
  ];
  return (
    <ol style={STEPS} aria-label={m["versions.step.label"]({ version: page.version.number })}>
      {steps.map((step) => (
        <li key={step.id} style={STEP} aria-current={step.state === "current" ? "step" : undefined}>
          <span aria-hidden="true" style={{ ...BAR, background: BAR_COLORS[step.state] }} />
          <span
            style={{
              ...STEP_NAME,
              ...(step.state === "current" ? { fontWeight: 600 } : {}),
              ...(step.state === "todo" ? { color: "var(--ko-muted)" } : {}),
            }}
          >
            <Icon
              name={STEP_ICONS[step.state]}
              size={15}
              style={{ color: ICON_COLORS[step.state] }}
            />
            {m[STEP_WORDS[step.id]]()}
          </span>
          <span style={STEP_DETAIL}>{step.detail}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * "Versions" of the project card (KO-603): the open versions, the followed one highlighted; a line follows its version,
 * "Toutes" opens the Versions app.
 */
function VersionsBox({
  list,
  followed,
  onFollow,
  onAll,
  m,
}: {
  list: VersionsList;
  followed: string;
  onFollow(number: string): void;
  onAll(): void;
  m: Messages;
}) {
  const open = list.versions.filter((version) => version.state !== "delivered");
  return (
    <div style={BOX}>
      <div style={BOX_HEAD}>
        <span>{m["versions.card.versions"]()}</span>
        <button type="button" style={ALL} onClick={onAll}>
          {m["versions.card.all"]()}
        </button>
      </div>
      <ul style={ROWS} aria-label={m["versions.badge.label"]()}>
        {open.map((version) => {
          const isFollowed = version.number === followed;
          return (
            <li key={version.number}>
              <button
                type="button"
                style={isFollowed ? FOLLOWED : ROW}
                aria-pressed={isFollowed}
                onClick={() => (isFollowed ? undefined : onFollow(version.number))}
              >
                <span>{m["versions.trail.version"]({ version: version.number })}</span>
                <span style={ROW_STATE}>{m[STATE_WORDS[version.state]]()}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * The project card of the desktop (KO-603, boards FinParBureauV2 and FinParMenu): the project and the version the desktop
 * follows, what it stands at (elements to frame, deliverables frozen, features once signed), its goal and whether it
 * moves beside the current version, its steps, and the box of the open versions, where another one can be followed.
 */
export default function ProjectCard({ emptyState }: WidgetProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(versionsMessages, locale), [locale]);
  const host = useModuleHost();
  const { openApp, hasApp } = useShell();
  const { read, failed, reload } = useCard(hasApp(ACCEPTANCE_APP));
  const follow = (number: string) =>
    void host.call("versions.follow", { projectId: host.projectId, version: number }).then(
      () => (host.changed ? host.changed() : reload()),
      () => reload(),
    );
  if (failed) {
    return (
      <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span>{m["versions.card.failed"]()}</span>
        <Button onClick={reload}>{m["versions.load.retry"]()}</Button>
      </div>
    );
  }
  if (read === undefined) {
    return (
      <div role="status" aria-busy="true" aria-label={m["versions.card.loading"]()}>
        <Skeleton width="40%" />
        <Skeleton width="70%" />
      </div>
    );
  }
  if (read === null) {
    return <p style={{ margin: 0, color: "var(--ko-muted)" }}>{emptyState.message}</p>;
  }
  const { list, page, acceptance } = read;
  const number = page.version.number;
  const line = list.versions.find((version) => version.number === number);
  const figure = figureOf(page, line, m, acceptance);
  const current = placeAmong(number, page.versions).current;
  const beside =
    current && current.number !== number
      ? m["versions.card.beside"]({ version: current.number })
      : "";
  // In acceptance, what still holds it back and how far the client's trials are (KO-1012).
  const sentence = acceptance
    ? acceptanceSentence(
        acceptance,
        m,
        page.client?.firstName ?? m["versions.client.fallbackName"](),
      )
    : [page.version.goal, beside].filter(Boolean).join(" ");
  return (
    <>
      <WidgetTitle>
        {m["versions.card.title"]({ project: page.project.name, version: number })}
      </WidgetTitle>
      <div style={TOP}>
        <div>
          <p style={FIGURE}>
            <span style={BIG}>{figure.count}</span>
            <span style={UNIT}>{figure.unit}</span>
          </p>
          {sentence ? <p style={SENTENCE}>{sentence}</p> : null}
        </div>
        <VersionsBox
          list={list}
          followed={number}
          onFollow={follow}
          onAll={() => openApp("versions", "/all")}
          m={m}
        />
      </div>
      <CardSteps page={page} {...(line ? { line } : {})} m={m} acceptance={acceptance} />
    </>
  );
}
