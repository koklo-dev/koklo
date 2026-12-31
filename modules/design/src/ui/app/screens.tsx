import {
  Button,
  DEFAULT_PER_PAGE,
  Icon,
  IconButton,
  Pagination,
  paginate,
  Segmented,
  SkeletonList,
  Table,
} from "@koklo/ui";
import type { CSSProperties } from "react";
import { H1, HEADING, LEAD, PAGE, ROW } from "./styles.ts";
import type { Messages } from "./words.ts";

/** A screen as `design.screens` gives it (KO-708). */
export interface ScreenRow {
  readonly id: string;
  readonly title: string;
  readonly purpose: string;
  readonly journey: string | null;
  readonly features: readonly string[];
  readonly state: "proposed" | "to_draw" | "to_review" | "with_client" | "validated";
  readonly dismissed: { readonly reason: string; readonly at: string } | null;
  readonly plannedFor: string | null;
  readonly change: "new" | "modified" | null;
  readonly changedIn: readonly string[];
}

export interface JourneyCount {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly count: number;
  readonly validated: number;
  readonly started: boolean;
}

export interface ScreensRead {
  readonly canWrite: boolean;
  readonly screens: readonly ScreenRow[];
  readonly versions: readonly {
    readonly number: string;
    readonly signed: boolean;
    readonly current: boolean;
    readonly frozen: boolean;
  }[];
  readonly version: string | null;
  readonly journeys: readonly JourneyCount[];
}

/** What the address holds after "?": the version picked (the version filter, a number or `all`) and the page. */
export interface ScreensAddress {
  readonly version: string | undefined;
  readonly page: number;
}

const VERSION = /^v?(\d+\.\d+\.\d+)$/;

export function readScreensAddress(path: string): ScreensAddress {
  const query = new URLSearchParams(path.split("?")[1] ?? "");
  const asked = query.get("for") ?? "";
  const page = Math.floor(Number(query.get("page")));
  return {
    version: asked === "all" ? asked : VERSION.exec(asked)?.[1],
    page: Number.isSafeInteger(page) && page > 1 ? page : 1,
  };
}

export function withScreensAddress(route: string, { version, page }: ScreensAddress): string {
  const query = new URLSearchParams();
  if (version !== undefined) query.set("for", version);
  if (page > 1) query.set("page", String(page));
  const text = query.toString();
  return text ? `${route}?${text}` : route;
}

const MUTED = "var(--ko-muted)";
const STRONG: CSSProperties = { fontWeight: 600 };
const ELLIPSIS: CSSProperties = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};
const STATE: CSSProperties = { fontSize: 14, fontWeight: 600 };
const FIT: CSSProperties = { containerType: "inline-size" };
const BACK: CSSProperties = {
  flex: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 20,
  inlineSize: 40,
  blockSize: 40,
};

const pageLabels = (m: Messages, navigation: string) => ({
  navigation,
  previous: m["design.page.previous"](),
  next: m["design.page.next"](),
  page: (page: number) => m["design.page.page"]({ page }),
});

const chevron = <Row,>(m: Messages) => ({
  id: "open",
  header: <span className="ko-visually-hidden">{m["design.screens.colOpen"]()}</span>,
  width: "50px",
  cell: (_: Row) => (
    <Icon name="chevron_right" size={20} directional className="ko-table__chevron" />
  ),
});

/** The version filter: the project's versions, then all of them (boards FinDesignEcrans, FinDesignV2). */
export function VersionFilter({
  read,
  value,
  onChange,
  m,
}: {
  read: ScreensRead;
  value: string;
  onChange(value: string): void;
  m: Messages;
}) {
  if (read.versions.length === 0) return null;
  const label = m["design.version.filter"]();
  return (
    <div style={ROW}>
      <span aria-hidden="true" style={{ color: MUTED, fontSize: 14, marginInlineEnd: 4 }}>
        {label}
      </span>
      <Segmented
        className="ko-segmented--large"
        label={label}
        value={value}
        onValueChange={onChange}
        options={[
          ...read.versions.map((version) => ({
            value: version.number,
            label: m["design.version.number"]({ version: version.number }),
          })),
          { value: "all", label: m["design.version.all"]() },
        ]}
      />
    </div>
  );
}

/** A journey's state on the Écrans page: "À dessiner", "En cours" once one screen is past drawing, "Validé" once all are. */
function journeyState(m: Messages, journey: JourneyCount) {
  if (journey.count > 0 && journey.validated === journey.count) {
    return { label: m["design.journeyState.validated"](), color: "var(--ko-green-text)" };
  }
  return journey.started
    ? { label: m["design.journeyState.inProgress"](), color: "var(--ko-amber-text)" }
    : { label: m["design.journeyState.toDraw"](), color: "var(--ko-text)" };
}

/** A screen's state as board FinDesignParcours says it, in its colour. */
export function screenState(m: Messages, state: ScreenRow["state"], client: string) {
  switch (state) {
    case "validated":
      return {
        label: m["design.screenState.validated"]({ client }),
        color: "var(--ko-green-text)",
      };
    case "with_client":
      return {
        label: m["design.screenState.withClient"]({ client }),
        color: "var(--ko-blue-text)",
      };
    case "to_review":
      return { label: m["design.screenState.toReview"](), color: "var(--ko-amber-text)" };
    case "proposed":
      return { label: m["design.screenState.proposed"](), color: MUTED };
    default:
      return { label: m["design.screenState.toDraw"](), color: "var(--ko-text)" };
  }
}

/**
 * The Version column (boards FinDesignParcours, FinDesignV2): the version a screen is planned for; in a later version
 * "· modifié" or "· nouvel écran"; in all versions "· modifié en v0.2.0" when a change of it is planned.
 */
export function versionCell(m: Messages, screen: ScreenRow, picked: string): string {
  if (screen.plannedFor === null && picked === "all") return m["design.version.later"]();
  const number = picked === "all" ? (screen.plannedFor ?? "") : picked;
  if (screen.change === "modified") return m["design.version.modified"]({ version: number });
  if (screen.change === "new") return m["design.version.newScreen"]({ version: number });
  if (picked === "all" && screen.changedIn.length > 0) {
    return m["design.version.changedIn"]({
      version: number,
      versions: screen.changedIn.map((item) => `v${item}`).join(", "),
    });
  }
  return screen.plannedFor === null
    ? m["design.version.later"]()
    : m["design.version.number"]({ version: number });
}

/** While the screens are read, or when reading failed. */
export function ScreensWaiting({
  failed,
  onRetry,
  m,
}: {
  failed: boolean;
  onRetry(): void;
  m: Messages;
}) {
  return failed ? (
    <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span>{m["design.load.failed"]()}</span>
      <Button onClick={onRetry}>{m["design.load.retry"]()}</Button>
    </div>
  ) : (
    <SkeletonList label={m["design.load.loading"]()} />
  );
}

/** The Écrans page once the list is validated (board FinDesignEcrans): the journeys, their counts and their state. */
export function ScreensPage({
  read,
  failed,
  onRetry,
  version,
  onVersion,
  page,
  onPage,
  onOpen,
  m,
}: {
  read: ScreensRead | undefined;
  failed: boolean;
  onRetry(): void;
  /** The version picked, or `all`. */
  version: string;
  onVersion(version: string): void;
  page: number;
  onPage(page: number): void;
  onOpen(journey: string): void;
  m: Messages;
}) {
  const journeys = read
    ? read.journeys.filter((journey) => version === "all" || journey.count > 0)
    : [];
  const view = paginate(journeys.length, page);
  return (
    <div style={{ ...PAGE, gap: 16 }}>
      <div style={HEADING}>
        <h1 style={H1}>{m["design.screens.title"]()}</h1>
        <p style={LEAD}>{m["design.screens.lead"]()}</p>
      </div>
      {!read ? (
        <ScreensWaiting failed={failed} onRetry={onRetry} m={m} />
      ) : (
        <>
          <VersionFilter read={read} value={version} onChange={onVersion} m={m} />
          <div style={FIT}>
            <Table
              className="ko-table--list ko-table--stack"
              label={m["design.screens.table"]()}
              rows={journeys.slice(
                (view.page - 1) * DEFAULT_PER_PAGE,
                view.page * DEFAULT_PER_PAGE,
              )}
              rowKey={(journey) => journey.id}
              onRowClick={(journey) => onOpen(journey.id)}
              empty={
                <p style={{ margin: 0, color: MUTED }}>
                  {version === "all"
                    ? m["design.screens.noneAll"]()
                    : m["design.screens.none"]({ version })}
                </p>
              }
              columns={[
                {
                  id: "journey",
                  header: m["design.screens.colJourney"](),
                  cell: (journey) => (
                    <span
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        lineHeight: 1.35,
                        paddingBlock: "4.5px 3.5px",
                        minInlineSize: 0,
                      }}
                    >
                      <strong style={{ ...ELLIPSIS, ...STRONG }}>{journey.title}</strong>
                      {journey.description ? (
                        <span style={{ ...ELLIPSIS, color: MUTED, fontSize: 14 }}>
                          {journey.description}
                        </span>
                      ) : null}
                    </span>
                  ),
                },
                {
                  id: "screens",
                  header: m["design.screens.colScreens"](),
                  width: "14%",
                  cell: (journey) => (
                    <span style={{ color: MUTED, fontSize: 14 }}>
                      {m["design.screens.count"]({ count: journey.count })}
                    </span>
                  ),
                },
                {
                  id: "validated",
                  header: m["design.screens.colValidated"](),
                  width: "14%",
                  cell: (journey) => (
                    <span style={{ color: MUTED, fontSize: 14 }}>
                      {m["design.screens.validated"]({
                        validated: journey.validated,
                        total: journey.count,
                      })}
                    </span>
                  ),
                },
                {
                  id: "state",
                  header: m["design.screens.colState"](),
                  width: "130px",
                  cell: (journey) => {
                    const state = journeyState(m, journey);
                    return <strong style={{ ...STATE, color: state.color }}>{state.label}</strong>;
                  },
                },
                chevron<JourneyCount>(m),
              ]}
            />
          </div>
          {view.total > 0 ? (
            <Pagination
              total={view.total}
              page={view.page}
              onPageChange={onPage}
              labels={pageLabels(m, m["design.screens.pages"]())}
              formatRange={(range) => m["design.page.range"](range)}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

/** A journey's screens (boards FinDesignParcours, FinDesignV2): N°, Écran, Fonctionnalités, Version, État. */
export function JourneyPage({
  journeyId,
  read,
  failed,
  onRetry,
  version,
  onVersion,
  page,
  onPage,
  client,
  onBack,
  onOpen,
  m,
}: {
  journeyId: string;
  read: ScreensRead | undefined;
  failed: boolean;
  onRetry(): void;
  version: string;
  onVersion(version: string): void;
  page: number;
  onPage(page: number): void;
  /** The client's first name: "Validé par Marie", "Chez Marie". */
  client: string;
  onBack(): void;
  onOpen(screen: string): void;
  m: Messages;
}) {
  const journey = read?.journeys.find((item) => item.id === journeyId);
  const screens = read
    ? read.screens.filter((screen) => screen.journey === journeyId && screen.dismissed === null)
    : [];
  const view = paginate(screens.length, page);
  const count = screens.length;
  const back = (
    <IconButton
      icon="chevron_left"
      label={m["design.journey.back"]()}
      onClick={onBack}
      style={BACK}
    />
  );
  return (
    <div style={{ ...PAGE, gap: 16 }}>
      <div style={{ ...ROW, flexWrap: "nowrap", alignItems: "center", gap: 14 }}>
        {back}
        <div style={{ ...HEADING, minInlineSize: 0 }}>
          <h1 style={H1}>{journey?.title ?? (read ? m["design.journey.unknown"]() : "")}</h1>
          {journey ? (
            <p style={LEAD}>
              {journey.description
                ? m["design.journey.line"]({ description: journey.description, count })
                : m["design.journey.lineAlone"]({ count })}
            </p>
          ) : null}
        </div>
      </div>
      {!read ? (
        <ScreensWaiting failed={failed} onRetry={onRetry} m={m} />
      ) : !journey ? null : (
        <>
          <VersionFilter read={read} value={version} onChange={onVersion} m={m} />
          <div style={{ ...FIT, marginBlockStart: 1 }}>
            <Table
              className="ko-table--list ko-table--stack"
              label={m["design.journey.table"]({ title: journey.title })}
              rows={screens.slice((view.page - 1) * DEFAULT_PER_PAGE, view.page * DEFAULT_PER_PAGE)}
              rowKey={(screen) => screen.id}
              onRowClick={(screen) => onOpen(screen.id)}
              empty={
                <p style={{ margin: 0, color: MUTED }}>
                  {version === "all"
                    ? m["design.journey.emptyAll"]()
                    : m["design.journey.empty"]({ version })}
                </p>
              }
              columns={[
                {
                  id: "number",
                  header: m["design.journey.colNumber"](),
                  kind: "id",
                  width: "8.5%",
                  cell: (screen) => <span style={{ fontSize: 14 }}>{screen.id}</span>,
                },
                {
                  id: "screen",
                  header: m["design.journey.colScreen"](),
                  width: "37.4%",
                  cell: (screen) => (
                    <span
                      title={[screen.title, screen.purpose].filter(Boolean).join(" · ")}
                      style={{ ...ELLIPSIS, display: "block" }}
                    >
                      <strong style={STRONG}>{screen.title}</strong>
                      {screen.purpose ? (
                        <span style={{ color: MUTED, fontSize: 14 }}> · {screen.purpose}</span>
                      ) : null}
                    </span>
                  ),
                },
                {
                  id: "features",
                  header: m["design.journey.colFeatures"](),
                  width: "17.4%",
                  cell: (screen) => (
                    <span style={{ ...ELLIPSIS, display: "block", color: MUTED, fontSize: 14 }}>
                      {screen.features.length > 0
                        ? screen.features.join(", ")
                        : m["design.journey.noFeature"]()}
                    </span>
                  ),
                },
                {
                  id: "version",
                  header: m["design.journey.colVersion"](),
                  width: "16.6%",
                  cell: (screen) => (
                    <span style={{ fontSize: 14 }}>{versionCell(m, screen, version)}</span>
                  ),
                },
                {
                  id: "state",
                  header: m["design.journey.colState"](),
                  cell: (screen) => {
                    const state = screenState(m, screen.state, client);
                    return <strong style={{ ...STATE, color: state.color }}>{state.label}</strong>;
                  },
                },
                chevron<ScreenRow>(m),
              ]}
            />
          </div>
          {view.total > 0 ? (
            <Pagination
              total={view.total}
              page={view.page}
              onPageChange={onPage}
              labels={pageLabels(m, m["design.journey.pages"]())}
              formatRange={(range) => m["design.page.range"](range)}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

/** A screen's sheet (KO-709): its number, title and purpose, and that the sheet comes next. */
export function ScreenSheetPage({
  screen,
  read,
  failed,
  onRetry,
  onBack,
  m,
}: {
  screen: string;
  read: ScreensRead | undefined;
  failed: boolean;
  onRetry(): void;
  onBack(): void;
  m: Messages;
}) {
  const found = read?.screens.find((item) => item.id === screen);
  return (
    <div style={PAGE}>
      <div style={{ ...ROW, flexWrap: "nowrap", alignItems: "center", gap: 14 }}>
        <IconButton
          icon="chevron_left"
          label={m["design.sheet.back"]()}
          onClick={onBack}
          style={BACK}
        />
        <div style={{ ...HEADING, gap: 4, minInlineSize: 0 }}>
          <h1 style={H1}>{found ? `${found.id} · ${found.title}` : screen}</h1>
          {found?.purpose ? <p style={LEAD}>{found.purpose}</p> : null}
        </div>
      </div>
      {!read ? (
        <ScreensWaiting failed={failed} onRetry={onRetry} m={m} />
      ) : (
        <p style={{ ...LEAD, fontSize: 14 }}>
          {found ? m["design.sheet.soon"]() : m["design.sheet.unknown"]()}
        </p>
      )}
    </div>
  );
}
