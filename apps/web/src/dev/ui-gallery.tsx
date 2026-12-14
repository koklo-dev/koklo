import {
  Badge,
  Button,
  IconButton,
  Pagination,
  SearchField,
  SearchNoResults,
  Table,
  type TableColumn,
  usePagination,
} from "@koklo/ui";
import { useMemo, useState } from "react";
import { type DemoFeature, type DemoText, useDemoContent } from "./demo-content.ts";
import { Section } from "./ui-section.tsx";

export function ButtonsSection() {
  const { text } = useDemoContent();
  return (
    <Section title={text.sections.buttons}>
      <div className="dev-ui__row">
        <Button variant="primary">{text.buttons.primary}</Button>
        <Button variant="koklo" icon="auto_awesome">
          {text.buttons.koklo}
        </Button>
        <Button variant="secondary">{text.buttons.secondary}</Button>
      </div>
      <div className="dev-ui__row">
        <Button size="sm" variant="quiet">
          {text.buttons.quiet}
        </Button>
        <Button size="sm" variant="danger">
          {text.buttons.danger}
        </Button>
        <Button size="sm" variant="primary" disabled>
          {text.buttons.primary}
        </Button>
        <IconButton icon="close" label={text.buttons.close} />
        <IconButton icon="more_horiz" label={text.buttons.more} variant="outline" size="sm" />
      </div>
    </Section>
  );
}

export function BadgesSection() {
  const { text } = useDemoContent();
  return (
    <Section title={text.sections.badges}>
      <div className="dev-ui__row">
        <Badge tone="new">{text.badges.new}</Badge>
        <Badge tone="changed">{text.badges.changed}</Badge>
        <Badge tone="retired">{text.badges.retired}</Badge>
        <Badge>{text.badges.neutral}</Badge>
      </div>
    </Section>
  );
}

function featureColumns(text: DemoText): TableColumn<DemoFeature>[] {
  const changeLabel = {
    new: text.badges.new,
    changed: text.badges.changed,
    retired: text.badges.retired,
  };
  return [
    { id: "name", header: text.table.name, cell: (row) => row.name },
    { id: "id", header: text.table.id, kind: "id", cell: (row) => row.id, width: "88px" },
    {
      id: "version",
      header: text.table.version,
      kind: "version",
      cell: (row) => row.version,
      width: "96px",
    },
    {
      id: "change",
      header: text.table.change,
      width: "124px",
      cell: (row) =>
        row.change ? <Badge tone={row.change}>{changeLabel[row.change]}</Badge> : null,
    },
  ];
}

/** `scope` names the theme column: two landmarks on one page need two names. */
export function TableSection({ scope }: { scope: string }) {
  const { text, features } = useDemoContent();
  const columns = useMemo(() => featureColumns(text), [text]);
  const [opened, setOpened] = useState<string | null>(null);
  const { rows, pagination } = usePagination(features);
  return (
    <Section title={text.sections.table}>
      <Table
        label={text.table.label}
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        onRowClick={(row) => setOpened(row.id)}
      />
      <Pagination
        {...pagination}
        formatRange={text.pagination.range}
        labels={{ ...text.pagination, navigation: text.pagination.navigation(scope) }}
      />
      {opened ? <p className="dev-ui__note">{text.table.opened(opened)}</p> : null}
    </Section>
  );
}

export function SearchSection({ scope }: { scope: string }) {
  const { text, features } = useDemoContent();
  const [query, setQuery] = useState(text.search.sample);
  const found = useMemo(
    () => features.filter((row) => row.name.toLowerCase().includes(query.toLowerCase())),
    [features, query],
  );
  return (
    <Section title={text.sections.search}>
      <SearchField
        value={query}
        onChange={setQuery}
        label={text.search.label(scope)}
        placeholder={text.search.placeholder}
        clearLabel={text.search.clear}
        shortcut={null}
      />
      {found.length === 0 ? (
        <SearchNoResults
          title={text.search.noResult(query)}
          description={text.search.noResultLead}
          askLabel={text.search.ask}
          onAsk={() => {}}
          clearLabel={text.search.clearShort}
          onClear={() => setQuery("")}
        />
      ) : (
        <p className="dev-ui__note">{found.map((row) => row.id).join(", ")}</p>
      )}
    </Section>
  );
}
