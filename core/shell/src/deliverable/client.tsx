import type { DeliverableClientSummary, SidebarSectionProps } from "@koklo/kit";
import {
  Button,
  DeliverableClientSummary as ClientSummaryView,
  DeliverableHeader,
  DeliverableItems,
  DeliverableSheet,
  EmptyState,
  Icon,
  SkeletonList,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useMemo } from "react";
import { WindowBreadcrumb, type WindowCrumb } from "../components/window-breadcrumb.tsx";
import { useKokloPage } from "../components/window-koklo.tsx";
import { WindowSidebarSection } from "../components/window-sidebar-section.tsx";
import { type ShellMessages, shellMessagesFor } from "../i18n.ts";
import { useModuleHost } from "../module-host.tsx";
import { useShell } from "../shell-context.tsx";
import type { AppWindowProps } from "../types.ts";
import { Failed, paginationOf, rangeOf, type Words } from "./pages.tsx";
import { useRead } from "./use-read.ts";
import type { DeliverableTranslate, DeliverableView } from "./view.ts";

/** Items a page of the client's read-only document shows (Jo's rule: a short paginated list, then a detail page). */
const PAGE_SIZE = 8;

const KOKLO_LINK: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 14px",
  border: 0,
  borderRadius: 20,
  background: "transparent",
  color: "var(--ko-koklo-text)",
  font: "inherit",
  fontSize: 15,
  fontWeight: 600,
  cursor: "pointer",
};

/** Where the client stands in a deliverable's pages: its summary, the document (a page of it), or one item. */
export interface ClientPlace {
  readonly document: boolean;
  readonly page: number;
  readonly section: string | null;
  readonly item: string | null;
}

/** `/data`, `/data/document?page=2`, `/data/document/tables/rendez_vous` under the module's base (`/data`). */
export function readClientPlace(path: string, base: string): ClientPlace {
  const [pathname = "", query = ""] = path.split("?");
  const rest = pathname.startsWith(base) ? pathname.slice(base.length) : "";
  const parts = rest.split("/").filter(Boolean).map(decodeURIComponent);
  const page = Math.max(1, Number.parseInt(new URLSearchParams(query).get("page") ?? "1", 10) || 1);
  return {
    document: parts[0] === "document",
    page,
    section: parts[0] === "document" ? (parts[1] ?? null) : null,
    item: parts[0] === "document" ? (parts[2] ?? null) : null,
  };
}

/** What a deliverable's document counts, in the reader's words (`6 tables, 31 champs`). */
export function measuresText(
  m: ShellMessages,
  measures: readonly { readonly unit: string; readonly count: number }[],
): string {
  return measures
    .map((measure) => {
      const key = `shell.deliverable.unit.${measure.unit}` as keyof ShellMessages;
      const say = m[key] as ((params: { count: number }) => string) | undefined;
      return say ? say({ count: measure.count }) : `${measure.count} ${measure.unit}`;
    })
    .join(", ");
}

const useClientSummary = (module: string) => {
  const host = useModuleHost();
  const read = useRead(host, host.projectId ? `client-summary:${module}` : undefined, () =>
    host.call<DeliverableClientSummary>(`${module}.clientSummary`, { projectId: host.projectId }),
  );
  return { host, read };
};

/**
 * The client's pages of a deliverable in her `Votre projet` (KO-1307, board FinMarieDonnees), for information: its
 * title, Koklo's plain-language lead and points, the line that says she has nothing to validate (her signature of the
 * version covers it), who wrote it and what the team's document holds, `Voir le document complet` (the document read
 * only, 8 items a page, then an item's sheet; never its file) and `Un mot pas clair ?` (Koklo, with the summary as the
 * page's subject). It reads `<module>.clientSummary`; a module's client screen renders it with its view and its words.
 */
export function DeliverableClientScreen({
  path,
  navigate,
  view,
  t,
}: AppWindowProps & { readonly view: DeliverableView; readonly t: DeliverableTranslate }) {
  const format = useFormat();
  const m = useMemo(() => shellMessagesFor(format.locale), [format.locale]);
  const { openPanel } = useShell();
  const base = `/${view.module}`;
  const title = view.client ? t(view.client.title) : t(view.title);
  const { read } = useClientSummary(view.module);
  const place = readClientPlace(path, base);
  const data = read.value;
  const item =
    place.item && data
      ? data.document.items.find(
          (entry) => entry.section === place.section && entry.id === place.item,
        )
      : undefined;
  useKokloPage(
    data?.summary
      ? {
          title: item?.title ?? title,
          subject: {
            deliverable: view.deliverable,
            read: `${view.module}.clientSummary`,
            ...(item ? { item: item.id } : {}),
          },
        }
      : undefined,
  );
  const documentTitle = m["shell.deliverable.client.document"]();
  const trail: WindowCrumb[] = [
    {
      id: "project",
      label: m["shell.deliverable.client.project"](),
      onSelect: () => navigate("/"),
    },
    ...(view.client ? [{ id: "group", label: t(view.client.group) }] : []),
    { id: "summary", label: title, onSelect: () => navigate(base) },
    ...(place.document
      ? [
          {
            id: "document",
            label: documentTitle,
            onSelect: () => navigate(`${base}/document`),
          },
        ]
      : []),
    ...(item ? [{ id: "item", label: item.title }] : []),
  ];
  const breadcrumb = (
    <WindowBreadcrumb label={m["shell.deliverable.client.trail"]()} items={trail} />
  );
  const words: Words = { m, t, app: title, module: view.module };

  if (!data) {
    return (
      <div className="ko-deliverable-page">
        {breadcrumb}
        {read.error ? (
          <Failed words={words} onRetry={read.reload} />
        ) : (
          <SkeletonList label={m["shell.deliverable.loading"]({ app: title })} />
        )}
      </div>
    );
  }
  const summary = data.summary;
  if (!summary) {
    return (
      <div className="ko-deliverable-page">
        {breadcrumb}
        <EmptyState
          title={m["shell.deliverable.client.missing"]({ title })}
          description={m["shell.deliverable.client.missingHint"]()}
        />
      </div>
    );
  }
  const ask = () => openPanel("koklo");
  const unclear = (
    <button type="button" style={KOKLO_LINK} onClick={ask}>
      <Icon name="auto_awesome" size={18} />
      {m["shell.deliverable.client.unclear"]()}
    </button>
  );

  if (place.item) {
    return (
      <div className="ko-deliverable-page">
        {breadcrumb}
        {item ? (
          <>
            <DeliverableHeader
              title={item.title}
              subtitle={item.summary || undefined}
              back={{
                label: m["shell.deliverable.client.backToDocument"](),
                onBack: () =>
                  navigate(`${base}/document${place.page > 1 ? `?page=${place.page}` : ""}`),
              }}
            />
            <DeliverableSheet
              label={m["shell.deliverable.sheetLabel"]({ item: item.title })}
              rows={item.sheet.rows}
              table={
                item.sheet.table
                  ? {
                      title: item.sheet.table.title ?? m["shell.deliverable.tableTitle"](),
                      columns: item.sheet.table.columns,
                      rows: item.sheet.table.rows,
                    }
                  : null
              }
            />
            <div style={{ display: "flex", justifyContent: "flex-end" }}>{unclear}</div>
          </>
        ) : (
          <EmptyState title={m["shell.deliverable.itemMissing"]()} />
        )}
      </div>
    );
  }

  if (place.document) {
    const sectionTitle = new Map(data.document.sections.map((entry) => [entry.id, entry.title]));
    const rows = data.document.items;
    const shown = rows.slice((place.page - 1) * PAGE_SIZE, place.page * PAGE_SIZE);
    return (
      <div className="ko-deliverable-page">
        {breadcrumb}
        <DeliverableHeader
          title={documentTitle}
          subtitle={m["shell.deliverable.client.documentLead"]({
            measures: measuresText(m, summary.measures),
          })}
          back={{
            label: m["shell.deliverable.client.backToSummary"](),
            onBack: () => navigate(base),
          }}
        />
        <DeliverableItems
          columns={[
            {
              id: "title",
              header: m["shell.deliverable.client.element"](),
              kind: "name",
              width: "220px",
              cell: (row) => row.title,
            },
            {
              id: "section",
              header: m["shell.deliverable.client.part"](),
              width: "160px",
              cell: (row) => sectionTitle.get(row.section) ?? row.section,
            },
            {
              id: "summary",
              header: m["shell.deliverable.client.description"](),
              cell: (row) => row.summary,
            },
          ]}
          rows={shown}
          rowKey={(row) => `${row.section}.${row.id}`}
          onOpen={(row) =>
            navigate(
              `${base}/document/${encodeURIComponent(row.section)}/${encodeURIComponent(row.id)}${place.page > 1 ? `?page=${place.page}` : ""}`,
            )
          }
          total={rows.length}
          page={place.page}
          perPage={PAGE_SIZE}
          onPage={(page) => navigate(`${base}/document?page=${page}`)}
          labels={{
            table: documentTitle,
            open: m["shell.deliverable.open"](),
            range: rangeOf(m),
            pagination: paginationOf(m),
          }}
        />
      </div>
    );
  }

  const measures = measuresText(m, summary.measures);
  const team = summary.frozenAt
    ? m["shell.deliverable.client.team"]({
        measures,
        date: format.date(summary.frozenAt, { day: "numeric", month: "short" }),
      })
    : m["shell.deliverable.client.teamUndated"]({ measures });
  return (
    <div className="ko-deliverable-page">
      {breadcrumb}
      <ClientSummaryView
        title={title}
        lead={summary.lead}
        info={m["shell.deliverable.client.info"]()}
        label={m["shell.deliverable.summaryPoints"]()}
        points={summary.points}
        footer={`${
          summary.byKoklo
            ? m["shell.deliverable.client.byKoklo"]()
            : m["shell.deliverable.client.byTeam"]()
        } ${team}`}
        actions={
          <>
            <Button variant="quiet" onClick={() => navigate(`${base}/document`)}>
              {m["shell.deliverable.client.openDocument"]()}
            </Button>
            {unclear}
          </>
        }
      />
    </div>
  );
}

/**
 * The deliverable's entry in her `Votre projet` sidebar (KO-1307): its title under the module's group header, once a
 * version holding it frozen is handed to her and it has a summary; nothing before, or while it is read.
 */
export function DeliverableClientSection({
  path,
  navigate,
  view,
  t,
}: SidebarSectionProps & { readonly view: DeliverableView; readonly t: DeliverableTranslate }) {
  const base = `/${view.module}`;
  const { read } = useClientSummary(view.module);
  if (!read.value?.summary || !view.client) return null;
  const here = path.split("?")[0] ?? "";
  return (
    <WindowSidebarSection
      label={t(view.client.group)}
      entries={[
        {
          id: `${view.module}-summary`,
          label: t(view.client.title),
          icon: view.client.icon,
          current: here === base || here.startsWith(`${base}/`),
          onSelect: () => navigate(base),
        },
      ]}
    />
  );
}
