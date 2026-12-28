import {
  Button,
  DEFAULT_PER_PAGE,
  Pagination,
  SearchNoResults,
  SkeletonList,
  Table,
} from "@koklo/ui";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { Found, FoundFeature, FunctionalApi } from "./api.ts";
import { type Messages, paginationLabels, STATES, versionLabel } from "./labels.ts";
import { chevronColumn } from "./parts.tsx";
import { BAR, ELLIPSIS, FIT, H1, HEADING, MUTED, NUMBER, PAGE, STRONG } from "./styles.ts";

/** The results of the words searched; what was found stays on screen while the next words are read. */
function useSearch(api: FunctionalApi, query: string, page: number) {
  const [read, setRead] = useState<{ found: Found; query: string }>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    api.search(query, page).then(
      (found) => mine === latest.current && setRead({ found, query }),
      () => mine === latest.current && setFailed(true),
    );
  }, [api, query, page]);
  useEffect(() => reload(), [reload]);
  return { read, failed, reload };
}

/** The features found, or that none is (boards FinCadrageRecherche, FinCadrageRechercheVide). */
export function SearchResults({
  api,
  query,
  page,
  onPage,
  onOpen,
  onClear,
  onAsk,
  search,
  m,
}: {
  api: FunctionalApi;
  query: string;
  page: number;
  onPage(page: number): void;
  onOpen(feature: string): void;
  onClear(): void;
  onAsk(): void;
  /** The search field of the header. */
  search: ReactNode;
  m: Messages;
}) {
  const { read, failed, reload } = useSearch(api, query, page);
  const found = read?.found;
  const none = found?.total === 0;
  return (
    <div style={{ ...PAGE, blockSize: none ? "100%" : undefined }}>
      <div style={{ ...BAR, gap: 16, minBlockSize: 40, marginBlock: none ? "-1px 1px" : "0 1px" }}>
        <div style={found && !none ? { ...HEADING, minInlineSize: 0 } : { minInlineSize: 0 }}>
          <h1 style={{ ...H1, overflowWrap: "anywhere" }}>
            {!found || none
              ? m["functional.search.heading"]()
              : m["functional.search.title"]({ query: read.query })}
          </h1>
          {found && !none ? (
            <p role="status" style={{ ...MUTED, fontSize: 15 }}>
              {m["functional.search.count"]({ features: found.total, groups: found.groupCount })}
            </p>
          ) : null}
        </div>
        <span style={{ marginBlockEnd: none ? 0 : 2 }}>{search}</span>
      </div>
      {failed ? (
        <div role="alert" style={{ display: "flex", gap: 12 }}>
          <span>{m["functional.page.loadFailed"]()}</span>
          <Button size="sm" onClick={reload}>
            {m["functional.page.retry"]()}
          </Button>
        </div>
      ) : !found ? (
        <SkeletonList label={m["functional.page.loading"]()} />
      ) : none ? (
        <div role="status" style={{ flex: 1, display: "grid", placeContent: "center" }}>
          <SearchNoResults
            title={m["functional.search.none"]({ query: read.query })}
            description={m["functional.search.noneLead"]()}
            askLabel={m["functional.search.ask"]()}
            onAsk={onAsk}
            clearLabel={m["functional.search.clear"]()}
            onClear={onClear}
          />
        </div>
      ) : (
        <>
          <div style={FIT}>
            <Table
              className="ko-table--list ko-table--stack"
              label={m["functional.search.table"]()}
              rows={found.features}
              rowKey={(feature) => feature.id}
              onRowClick={(feature) => onOpen(feature.id)}
              columns={[
                {
                  id: "number",
                  header: m["functional.group.colNumber"](),
                  width: "102px",
                  cell: (feature) => <span style={NUMBER}>{feature.id}</span>,
                },
                {
                  id: "feature",
                  header: m["functional.group.colFeature"](),
                  cell: (feature) => (
                    <span
                      title={[feature.title, feature.summary].filter(Boolean).join(" · ")}
                      style={{ ...ELLIPSIS, display: "block" }}
                    >
                      <strong style={STRONG}>{feature.title}</strong>
                      {feature.summary ? (
                        <span style={{ ...MUTED, fontSize: 14 }}> · {feature.summary}</span>
                      ) : null}
                    </span>
                  ),
                },
                {
                  id: "group",
                  header: m["functional.groups.colGroup"](),
                  width: "206px",
                  cell: (feature) => (
                    <span
                      title={feature.groupTitle}
                      style={{ ...MUTED, ...ELLIPSIS, display: "block", fontSize: 14 }}
                    >
                      {feature.groupTitle}
                    </span>
                  ),
                },
                {
                  id: "version",
                  header: m["functional.group.colVersion"](),
                  width: "166px",
                  cell: (feature) => (
                    <span style={{ fontSize: 14 }}>{versionLabel(m, feature.plannedFor)}</span>
                  ),
                },
                {
                  id: "state",
                  header: m["functional.groups.colState"](),
                  width: "126px",
                  cell: (feature) => (
                    <strong style={{ fontSize: 14, color: STATES[feature.state].color }}>
                      {m[STATES[feature.state].label]()}
                    </strong>
                  ),
                },
                chevronColumn<FoundFeature>(m),
              ]}
            />
          </div>
          <Pagination
            total={found.total}
            page={found.page}
            perPage={DEFAULT_PER_PAGE}
            onPageChange={onPage}
            labels={paginationLabels(m, m["functional.group.pages"]())}
            formatRange={(range) => m["functional.page.range"](range)}
          />
        </>
      )}
    </div>
  );
}
