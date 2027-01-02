import { readOf, useModuleHost, useShell } from "@koklo/shell";
import {
  Button,
  Icon,
  Pagination,
  paginate,
  SkeletonList,
  Table,
  type TableColumn,
  useFormat,
} from "@koklo/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import type { VersionElement, VersionElements } from "../../operations/specs.ts";
import type { Messages } from "./parts.tsx";
import {
  CELL,
  CELL_MUTED,
  CELL_STRONG,
  ELLIPSIS,
  FROZEN,
  LEAD,
  MUTED,
  NUMBER,
  STATE_CELL,
  STRONG,
  WAITING,
} from "./styles.ts";

/**
 * The elements planned for a version, or for none (`version` null: "Plus tard"), read again when something changed here
 * or elsewhere (an element planned, a deliverable frozen); what was read stays meanwhile, until another version is asked.
 */
export function useElements(version: string | null) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  // Shared with the other windows reading the same after a change (KO-1280).
  const shared = readOf(host);
  const [read, setRead] = useState<VersionElements>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    shared<VersionElements>("versions.elements", { projectId, version }).then(
      (answer) => mine === latest.current && setRead(answer),
      () => mine === latest.current && setFailed(true),
    );
  }, [shared, projectId, version]);
  useEffect(() => {
    setRead(undefined);
    reload();
  }, [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { elements: read?.elements, failed, reload };
}

const STATE_WORDS = {
  toFrame: "versions.elements.toFrame",
  frozen: "versions.elements.frozen",
  unplanned: "versions.elements.unplanned",
} as const satisfies Record<VersionElement["state"], keyof Messages>;

/** Where an element comes from, in words: noted by someone, a client's idea, drawn from the idea, asked for. */
export function originWords(
  m: Messages,
  origin: VersionElement["origin"],
  date: (at: string) => string,
): string {
  switch (origin.kind) {
    case "idea":
      return origin.kept ? m["versions.elements.kept"]() : m["versions.elements.fromIdea"]();
    case "client":
      return origin.by
        ? m["versions.elements.client"]({ person: origin.by, date: date(origin.at) })
        : m["versions.elements.clientNoName"]({ date: date(origin.at) });
    case "requested":
      return origin.by
        ? m["versions.elements.requested"]({ person: origin.by, date: date(origin.at) })
        : m["versions.elements.requestedNoName"]({ date: date(origin.at) });
    default:
      return origin.by
        ? m["versions.elements.noted"]({ person: origin.by, date: date(origin.at) })
        : m["versions.elements.notedNoName"]({ date: date(origin.at) });
  }
}

/**
 * A deliverable's name beside an engine deliverable's item (`Données`), KO-1306. The Functional spec's features and
 * Design's elements keep the row their boards draw: their title alone.
 */
const ENGINE_WORDS = {
  data: "versions.deliverable.data",
  architecture: "versions.deliverable.architecture",
  technical: "versions.deliverable.technical",
  security: "versions.deliverable.security",
  quality: "versions.deliverable.quality",
} as const satisfies Record<
  Exclude<VersionElement["deliverable"], "functional" | "design">,
  keyof Messages
>;

const engineWords = (element: VersionElement): keyof Messages | null =>
  element.deliverable === "functional" || element.deliverable === "design"
    ? null
    : ENGINE_WORDS[element.deliverable];

/** An element's title, and the deliverable it belongs to when it is an engine item (`Rendez-vous · Données`). */
function ElementTitle({ element, m }: { element: VersionElement; m: Messages }) {
  const words = engineWords(element);
  if (!words) return <span style={{ ...CELL_STRONG, ...ELLIPSIS }}>{element.title}</span>;
  return (
    <span style={{ ...CELL, ...ELLIPSIS }}>
      <span style={STRONG}>{element.title}</span>
      <span style={{ ...MUTED, fontSize: 14 }}>{` · ${m[words]()}`}</span>
    </span>
  );
}

/**
 * The number column: as wide as the boards draw it (`base`, for `F-004`), wider only when engine items' keys
 * (`rendez_vous`) are in the list, so that none is cut. `engineIds` holds those keys alone.
 */
export const numberWidth = (engineIds: readonly string[], base: number): string => {
  if (engineIds.length === 0) return `${base}px`;
  const longest = Math.max(...engineIds.map((id) => id.length));
  return `${Math.max(base, Math.ceil(base - 42 + 8.5 * longest))}px`;
};

function columnsOf(
  m: Messages,
  date: (at: string) => string,
  elements: readonly VersionElement[],
): TableColumn<VersionElement>[] {
  // Features and Design's elements: the boards' `Fonctionnalité`; with an engine item, `Élément` and its name.
  const mixed = elements.some((element) => engineWords(element) !== null);
  return [
    {
      id: "number",
      header: m["versions.elements.number"](),
      width: numberWidth(
        elements.filter((element) => engineWords(element) !== null).map((element) => element.id),
        102,
      ),
      cell: (element) => <span style={NUMBER}>{element.id}</span>,
    },
    {
      id: "title",
      header: mixed ? m["versions.elements.element"]() : m["versions.elements.feature"](),
      cell: (element) => <ElementTitle element={element} m={m} />,
    },
    {
      id: "change",
      header: m["versions.elements.change"](),
      width: "112px",
      cell: (element) => (
        <span style={{ ...CELL, fontSize: 14 }}>
          {element.change === "new"
            ? m["versions.elements.new"]()
            : m["versions.elements.modified"]()}
        </span>
      ),
    },
    {
      id: "origin",
      header: m["versions.elements.origin"](),
      width: "236px",
      cell: (element) => (
        <span style={{ ...CELL_MUTED, ...ELLIPSIS }}>{originWords(m, element.origin, date)}</span>
      ),
    },
    {
      id: "state",
      header: m["versions.elements.state"](),
      width: "112px",
      cell: (element) => (
        <span
          style={{
            ...CELL,
            ...STATE_CELL,
            ...(element.state === "frozen" ? FROZEN : WAITING),
          }}
        >
          {m[STATE_WORDS[element.state]]()}
        </span>
      ),
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["versions.elements.openColumn"]()}</span>,
      width: "50px",
      cell: (element) => (
        <Icon
          name="chevron_right"
          size={20}
          directional
          className="ko-table__chevron"
          aria-label={m["versions.elements.open"]({ id: element.id })}
        />
      ),
    },
  ];
}

/**
 * The table N° / Fonctionnalité / Changement / D'où elle vient / État of a version's elements, or of "Plus tard"
 * (boards FinParV3, FinVersionsSuivante, FinParPlusTard), with the shared pagination and how to add an element. A row
 * opens the element's sheet in its deliverable's window.
 */
export function ElementsTable({ version, m }: { version: string | null; m: Messages }) {
  const { openApp } = useShell();
  const format = useFormat();
  const { elements, failed, reload } = useElements(version);
  const [page, setPage] = useState(1);
  const date = (at: string) => format.date(at, { day: "numeric", month: "short" });
  const label =
    version === null
      ? m["versions.elements.laterLabel"]()
      : m["versions.elements.label"]({ version });
  // One pixel higher than the pagination's gap would put it, where the boards draw it.
  const closing = (
    <p style={{ ...LEAD, fontSize: 14, marginBlockStart: -1 }}>{m["versions.later.closing"]()}</p>
  );
  if (!elements) {
    return failed ? (
      <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span>{m["versions.elements.failed"]()}</span>
        <Button onClick={reload}>{m["versions.load.retry"]()}</Button>
      </div>
    ) : (
      <SkeletonList label={m["versions.elements.loading"]()} />
    );
  }
  if (elements.length === 0) {
    return (
      <>
        <p style={{ ...LEAD, color: "var(--ko-text)" }}>
          {version === null
            ? m["versions.elements.laterEmpty"]()
            : m["versions.elements.empty"]({ version })}
        </p>
        {closing}
      </>
    );
  }
  const view = paginate(elements.length, page);
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 25 }}>
        <Table<VersionElement>
          className="ko-table--list ko-table--stack"
          label={label}
          rows={elements.slice(view.from - 1, view.to)}
          rowKey={(element) => `${element.deliverable}:${element.id}`}
          onRowClick={(element) => openApp(element.open.app, element.open.path)}
          columns={columnsOf(m, date, elements)}
        />
        <Pagination
          total={view.total}
          page={view.page}
          onPageChange={setPage}
          labels={{
            navigation: m["versions.elements.pages"](),
            previous: m["versions.table.previous"](),
            next: m["versions.table.next"](),
            page: (number) => m["versions.table.page"]({ page: number }),
          }}
          formatRange={(range) => m["versions.table.range"](range)}
        />
      </div>
      {closing}
    </>
  );
}
