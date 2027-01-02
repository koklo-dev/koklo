import {
  DELIVERABLE_NO_GROUP,
  type DeliverableGroups,
  type DeliverableItemPage,
  type DeliverableItemsPage,
  type DeliverableOverview,
} from "@koklo/kit";
import {
  Button,
  DeliverableCode,
  DeliverableHeader,
  DeliverableItems,
  type DeliverableItemsColumn,
  DeliverableSheet,
  DeliverableViewSwitch,
  EmptyState,
  ErrorState,
  type PaginationLabels,
  type PaginationRange,
  SearchNoResults,
  SkeletonList,
} from "@koklo/ui";
import type { ReactNode } from "react";
import type { ShellMessages } from "../i18n.ts";
import type { ModuleHost } from "../module-host.tsx";
import type { DeliverableAddress } from "./address.ts";
import { useRead } from "./use-read.ts";
import type {
  DeliverableColumnView,
  DeliverableSectionView,
  DeliverableTranslate,
  DeliverableView,
} from "./view.ts";

/** The pages of a deliverable's window that read a list or an item (KO-1303). */

export type Section = DeliverableOverview["sections"][number];
export type ItemRow = DeliverableItemsPage["items"][number];

export interface Words {
  readonly m: ShellMessages;
  readonly t: DeliverableTranslate;
  readonly app: string;
  /** The module whose message keys a cell or a sheet's value may be (`data.type.text`): those are translated. */
  readonly module?: string;
}

const MESSAGE_KEY = /^[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+$/;

/**
 * A value the server gives as it is (`rendez_vous`, `→ clientes`, `8`), or as one of the module's message keys
 * (`data.type.timestamp`, `data.yes`), which the reader's language says (`date et heure`, `Oui`), KO-1304.
 */
export function shownValue(words: Words, value: string): string {
  return words.module && value.startsWith(`${words.module}.`) && MESSAGE_KEY.test(value)
    ? words.t(value)
    : value;
}

export interface End {
  readonly status: ReactNode;
  readonly actions: ReactNode;
  readonly search: ReactNode;
}

export type Call = <Output>(operation: string, input?: Record<string, unknown>) => Promise<Output>;

export interface ListProps {
  readonly host: ModuleHost;
  readonly call: Call;
  readonly section: Section;
  readonly shown: DeliverableSectionView;
  readonly words: Words;
  readonly end: End;
}

/** A group's items, or a flat section's, 8 a page (board FinDonneesGroupe). */
export function ItemsPage({
  host,
  call,
  section,
  shown,
  group,
  groupTitle,
  groupDescription,
  version,
  page,
  words,
  end,
  onPage,
  onOpen,
  onBack,
}: ListProps & {
  readonly group: string | undefined;
  readonly groupTitle: string | undefined;
  readonly groupDescription: string | undefined;
  readonly version: string | undefined;
  readonly page: number;
  onPage(page: number): void;
  onOpen(row: ItemRow): void;
  onBack: (() => void) | undefined;
}) {
  const { m, t, app } = words;
  const key = `items:${section.id}/${group ?? ""}@${version ?? ""}#${page}`;
  const items = useRead(host, key, () =>
    call<DeliverableItemsPage>("items", {
      section: section.id,
      ...(group === undefined ? {} : { group: group === DELIVERABLE_NO_GROUP ? "none" : group }),
      ...versionInput(version),
      page,
    }),
  );
  const list = items.value;
  const sectionName = t(shown.title);
  const title =
    group === undefined
      ? sectionName
      : group === DELIVERABLE_NO_GROUP
        ? m["shell.deliverable.noGroup"]()
        : (groupTitle ?? list?.group?.title ?? group);
  const description =
    group === undefined ? undefined : (groupDescription ?? list?.group?.description);
  const subtitle =
    group === undefined
      ? shown.lead
        ? t(shown.lead, { items: section.items, groups: section.groups })
        : undefined
      : list
        ? description
          ? m["shell.deliverable.groupLine"]({ description, count: list.total })
          : m["shell.deliverable.items"]({ count: list.total })
        : description;
  return (
    <>
      <DeliverableHeader
        title={title}
        subtitle={subtitle}
        back={onBack ? { label: m["shell.deliverable.backToGroups"](), onBack } : undefined}
        {...end}
      />
      {list ? (
        list.total === 0 ? (
          <EmptyState
            title={
              group === undefined
                ? m["shell.deliverable.sectionEmpty"]({ section: sectionName })
                : m["shell.deliverable.groupEmpty"]()
            }
          />
        ) : (
          <DeliverableItems
            columns={columnsOf(shown, words)}
            rows={list.items}
            rowKey={(row) => row.id}
            onOpen={onOpen}
            total={list.total}
            page={list.page}
            perPage={list.pageSize}
            onPage={onPage}
            labels={{
              table: m["shell.deliverable.itemsTable"]({ group: title }),
              open: m["shell.deliverable.open"](),
              range: rangeOf(m),
              pagination: paginationOf(m),
            }}
          />
        )
      ) : items.error ? (
        <Failed words={words} onRetry={items.reload} />
      ) : (
        <SkeletonList label={m["shell.deliverable.loading"]({ app })} />
      )}
    </>
  );
}

/** The items of a section whose words hold the search's, with their group (ux-rules.md: results with a Group column). */
export function SearchPage({
  host,
  call,
  section,
  shown,
  groups,
  version,
  address,
  words,
  end,
  onPage,
  onOpen,
  onClear,
  onAsk,
}: ListProps & {
  readonly groups: DeliverableGroups | undefined;
  readonly version: string | undefined;
  readonly address: DeliverableAddress;
  onPage(page: number): void;
  onOpen(row: ItemRow): void;
  onClear(): void;
  onAsk(): void;
}) {
  const { m, t, app } = words;
  const key = `search:${section.id}?${address.query}@${version ?? ""}#${address.found}`;
  const found = useRead(host, key, () =>
    call<DeliverableItemsPage>("items", {
      section: section.id,
      query: address.query,
      ...versionInput(version),
      page: address.found,
    }),
  );
  const list = found.value;
  const sectionName = t(shown.title);
  const groupTitle = (row: ItemRow) =>
    groups?.groups.find((item) => item.id === row.group)?.title ?? m["shell.deliverable.noGroup"]();
  const columns: DeliverableItemsColumn<ItemRow>[] = [
    ...columnsOf(shown, words),
    ...(section.flat
      ? []
      : [
          { id: "group", header: m["shell.deliverable.group"](), width: "180px", cell: groupTitle },
        ]),
  ];
  return (
    <>
      <DeliverableHeader
        title={m["shell.deliverable.searchHeading"]({ section: sectionName })}
        subtitle={
          list
            ? m["shell.deliverable.searchFound"]({ count: list.total, query: address.query })
            : undefined
        }
        {...end}
      />
      {list ? (
        list.total === 0 ? (
          <SearchNoResults
            title={m["shell.deliverable.searchNone"]()}
            askLabel={m["shell.deliverable.searchAsk"]()}
            onAsk={onAsk}
            clearLabel={m["shell.deliverable.searchClear"]()}
            onClear={onClear}
          />
        ) : (
          <DeliverableItems
            columns={columns}
            rows={list.items}
            rowKey={(row) => row.id}
            onOpen={onOpen}
            total={list.total}
            page={list.page}
            perPage={list.pageSize}
            onPage={onPage}
            labels={{
              table: m["shell.deliverable.searchHeading"]({ section: sectionName }),
              open: m["shell.deliverable.open"](),
              range: rangeOf(m),
              pagination: paginationOf(m),
            }}
          />
        )
      ) : found.error ? (
        <Failed words={words} onRetry={found.reload} />
      ) : (
        <SkeletonList label={m["shell.deliverable.loading"]({ app })} />
      )}
    </>
  );
}

/** An item's page (boards FinDonneesTable, FinDonneesYaml): its sheet and its table, or the exact file. */
export function ItemPage({
  host,
  call,
  section,
  shown,
  id,
  yaml,
  words,
  end,
  onView,
  onEdit,
  onBack,
  backLabel,
}: ListProps & {
  readonly id: string;
  readonly yaml: boolean;
  onView(yaml: boolean): void;
  /** `Modifier`: shown while the person may write the item. */
  readonly onEdit?: (() => void) | undefined;
  onBack(): void;
  readonly backLabel: string;
}) {
  const { m, t, app } = words;
  const item = useRead(host, `item:${section.id}/${id}`, () =>
    call<DeliverableItemPage>("item", { section: section.id, id }),
  );
  const read = item.value;
  const back = { label: backLabel, onBack };
  if (!read) {
    return (
      <>
        <DeliverableHeader title={id} back={back} {...end} />
        {item.error === "kit.error.notFound" ? (
          <EmptyState title={m["shell.deliverable.itemMissing"]()} />
        ) : item.error ? (
          <Failed words={words} onRetry={item.reload} />
        ) : (
          <SkeletonList label={m["shell.deliverable.loading"]({ app })} />
        )}
      </>
    );
  }
  const { sheet } = read;
  const Detail = shown.itemDetail;
  return (
    <>
      <DeliverableHeader
        title={read.item.title}
        code={read.item.id}
        subtitle={read.item.summary || read.group?.title}
        back={back}
        {...end}
      />
      <div className="ko-deliverable-item-bar">
        <DeliverableViewSwitch
          label={m["shell.deliverable.view"]()}
          sheet={m["shell.deliverable.sheet"]()}
          yaml={m["shell.deliverable.yaml"]()}
          value={yaml ? "yaml" : "sheet"}
          onChange={(next) => onView(next === "yaml")}
        />
        {onEdit && read.canWrite ? (
          <Button size="sm" icon="edit" onClick={onEdit}>
            {m["shell.deliverable.edit"]()}
          </Button>
        ) : null}
      </div>
      {yaml ? (
        <DeliverableCode
          title={m["shell.deliverable.file"]()}
          code={read.file?.content ?? null}
          missing={m["shell.deliverable.fileMissing"]()}
        />
      ) : (
        <DeliverableSheet
          label={m["shell.deliverable.sheetLabel"]({ item: read.item.title })}
          rows={sheet.rows.map((row) => ({
            label: t(row.label),
            value: shownValue(words, row.value),
          }))}
          table={
            sheet.table
              ? {
                  title: shown.tableTitle
                    ? t(shown.tableTitle)
                    : m["shell.deliverable.tableTitle"](),
                  columns: sheet.table.columns.map((column) => t(column)),
                  rows: sheet.table.rows.map((cells) =>
                    cells.map((cell) => shownValue(words, cell)),
                  ),
                }
              : null
          }
        />
      )}
      {!yaml && Detail ? (
        <Detail module={words.module ?? ""} section={shown} item={read} t={t} call={call} />
      ) : null}
    </>
  );
}

/** A deliverable's page; a drawing fills it, with no margin (`canvas`). */
export function Page({ children, canvas }: { children: ReactNode; canvas?: boolean }) {
  return (
    <div
      className={canvas ? "ko-deliverable-page ko-deliverable-page--canvas" : "ko-deliverable-page"}
    >
      {children}
    </div>
  );
}

export function Failed({ words, onRetry }: { words: Words; onRetry(): void }) {
  const { app, m } = words;
  return (
    <ErrorState
      title={m["shell.deliverable.loadFailed"]({ app })}
      description={m["shell.deliverable.loadFailedHint"]()}
      action={
        <Button size="sm" onClick={onRetry}>
          {m["shell.deliverable.retry"]()}
        </Button>
      }
    />
  );
}

export const viewOf = (view: DeliverableView, id: string) =>
  view.sections.find((item) => item.id === id);

export const versionInput = (version: string | undefined) => (version ? { version } : {});

/** A list's columns as the module's view names them; the item's title alone when it names none. */
function columnsOf(shown: DeliverableSectionView, words: Words): DeliverableItemsColumn<ItemRow>[] {
  const { t } = words;
  const columns = shown.columns ?? [{ label: shown.title, value: "title", kind: "name" as const }];
  return columns.map((column, index) => ({
    id: `${index}`,
    header: t(column.label),
    ...(column.kind ? { kind: column.kind } : {}),
    ...(column.width ? { width: column.width } : {}),
    cell: (row: ItemRow) =>
      column.value === "id"
        ? row.id
        : column.value === "title"
          ? row.title
          : column.value === "summary"
            ? row.summary
            : cellOf(column, row.cells[column.value] ?? ""),
  }));
  function cellOf(column: DeliverableColumnView, value: string): string {
    if (column.count === undefined) return shownValue(words, value);
    const count = Number(value);
    return Number.isFinite(count) ? t(column.count, { count }) : value;
  }
}

export const rangeOf = (m: ShellMessages) => (range: PaginationRange) =>
  m["shell.deliverable.range"](range);

export const paginationOf = (m: ShellMessages): PaginationLabels => ({
  navigation: m["shell.deliverable.pages"](),
  previous: m["shell.deliverable.previous"](),
  next: m["shell.deliverable.next"](),
  page: (page) => m["shell.deliverable.page"]({ page }),
});
