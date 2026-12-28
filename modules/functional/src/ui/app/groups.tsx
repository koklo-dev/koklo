import { Button, Pagination, Table, usePagination } from "@koklo/ui";
import { useMemo } from "react";
import type { GroupLine, SpecVersion } from "./api.ts";
import { type Messages, paginationLabels } from "./labels.ts";
import { VersionFilter } from "./parts.tsx";
import { H1, MUTED, PAGE, ROW } from "./styles.ts";

/** The table of the groups (boards FinCadrageFige, FinCadrageEssentiel); the counts follow "Planned for". */
export function GroupsHome({
  groups,
  versions,
  version,
  onVersion,
  canWrite,
  onAdd,
  onOpen,
  m,
}: {
  groups: readonly GroupLine[];
  versions: readonly SpecVersion[];
  version: string;
  onVersion(version: string): void;
  canWrite: boolean;
  onAdd(): void;
  onOpen(id: string): void;
  m: Messages;
}) {
  const { rows, pagination } = usePagination(groups);
  const total = useMemo(
    () => ({
      groups: groups.length,
      features: groups.reduce((sum, group) => sum + group.featureCount, 0),
      criteria: groups.reduce((sum, group) => sum + group.criteriaCount, 0),
    }),
    [groups],
  );
  return (
    <div style={PAGE}>
      <div style={ROW}>
        <h1 style={H1}>{m["functional.groups.title"]()}</h1>
        <span style={{ ...MUTED, fontSize: 15 }}>{m["functional.groups.counts"](total)}</span>
        {canWrite ? (
          <Button icon="add" onClick={onAdd} style={{ marginInlineStart: "auto" }}>
            {m["functional.groups.add"]()}
          </Button>
        ) : null}
      </div>
      <VersionFilter versions={versions} value={version} onChange={onVersion} m={m} />
      <Table
        label={m["functional.groups.table"]()}
        rows={rows}
        rowKey={(group) => group.id}
        onRowClick={(group) => onOpen(group.id)}
        columns={[
          {
            id: "group",
            header: m["functional.groups.colGroup"](),
            cell: (group) => (
              <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.35 }}>
                <strong>{group.title}</strong>
                <span style={MUTED}>{group.description}</span>
              </span>
            ),
          },
          {
            id: "features",
            header: m["functional.groups.colFeatures"](),
            width: "170px",
            cell: (group) => m["functional.groups.features"]({ count: group.featureCount }),
          },
          {
            id: "criteria",
            header: m["functional.groups.colCriteria"](),
            width: "120px",
            cell: (group) => m["functional.groups.criteria"]({ count: group.criteriaCount }),
          },
          {
            id: "state",
            header: m["functional.groups.colState"](),
            width: "120px",
            cell: (group) =>
              group.featureCount > 0
                ? m["functional.groups.written"]()
                : m["functional.groups.toWrite"](),
          },
        ]}
      />
      <Pagination
        {...pagination}
        labels={{ ...paginationLabels(m), navigation: m["functional.groups.pages"]() }}
        formatRange={(range) => m["functional.page.range"](range)}
      />
    </div>
  );
}
