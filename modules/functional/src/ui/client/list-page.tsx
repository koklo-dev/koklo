import {
  Button,
  Icon,
  Pagination,
  paginate,
  SearchField,
  SearchNoResults,
  Table,
  useFormat,
} from "@koklo/ui";
import type { CSSProperties } from "react";
import { foldText } from "../../domain/spec.ts";
import { CLIENT_HOME, withListState } from "./address.ts";
import {
  ELLIPSIS,
  FIT,
  H1,
  LEAD,
  type Messages,
  MUTED,
  PAGE,
  ROW,
  STRONG,
  StateWord,
} from "./parts.tsx";
import { SignBanner } from "./sign-parts.tsx";
import type { ClientGroup, ClientSpec } from "./use-client-spec.ts";

const BANNER: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  padding: "14px 14px 14px 18px",
  borderRadius: 18,
  background: "var(--ko-amber-bg)",
};
const DONE: CSSProperties = { ...BANNER, background: "var(--ko-green-bg)" };

/** Whether the words are in the group's title or description, or in one of its features. */
function finds(group: ClientGroup, words: string): boolean {
  const wanted = foldText(words.trim());
  if (wanted === "") return true;
  return [
    group.title,
    group.description,
    ...group.features.flatMap((feature) => [feature.title, feature.summary]),
  ].some((text) => foldText(text).includes(wanted));
}

/**
 * The list of groups (boards FinMarieValider, FinMarieValiderSombre, FinMarieToutValide): how many, how many she
 * validated and who sent them when, the search, the banner of what is left (or that all is validated, with
 * `Signer la version` once she may sign, KO-605, or when she signed), and the groups, ten a page.
 */
export function ListPage({
  spec,
  page,
  query,
  onPlace,
  onOpen,
  onAsk,
  onSign,
  m,
}: {
  spec: ClientSpec;
  page: number;
  query: string;
  /** Keeps the list's page and words in the window's address. */
  onPlace(path: string): void;
  onOpen(group: string): void;
  onAsk(): void;
  /** Opens the signing dialog (KO-605). */
  onSign(): void;
  m: Messages;
}) {
  const format = useFormat();
  const validated = spec.groups.filter((group) => group.state === "validated").length;
  // The groups left to validate come first, as the board says; a group she asked to change still waits for her once
  // they are done.
  const toValidate = spec.groups.filter((group) => group.state === "to_validate");
  const remaining =
    toValidate.length > 0
      ? toValidate
      : spec.groups.filter((group) => group.state === "change_requested");
  const shown = spec.groups.filter((group) => finds(group, query));
  const view = paginate(shown.length, page);
  const date = spec.submitted
    ? format.date(spec.submitted.at, { day: "numeric", month: "short" })
    : "";
  const counts = { groups: spec.groups.length, validated };
  // The board names the sender by first name, as the team's other screens do.
  const lead = spec.submitted?.by
    ? m["functional.client.lead"]({
        ...counts,
        author: spec.submitted.by.trim().split(/\s+/)[0] ?? spec.submitted.by,
        date,
      })
    : m["functional.client.leadNoAuthor"]({ ...counts, date });
  const first = remaining[0];
  const allDone = spec.groups.length > 0 && validated === spec.groups.length;
  return (
    <div style={{ ...PAGE, gap: 17 }}>
      <div style={{ ...ROW, justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
        <div style={{ display: "grid", gap: 6, flex: "1 1 280px", minInlineSize: 0 }}>
          <h1 style={H1}>{m["functional.client.group"]()}</h1>
          <p style={LEAD}>{lead}</p>
        </div>
        <SearchField
          value={query}
          onChange={(next) =>
            onPlace(withListState(CLIENT_HOME, { page: 1, query: next.slice(0, 200) }))
          }
          label={m["functional.client.search"]()}
          placeholder={m["functional.client.search"]()}
          clearLabel={m["functional.client.searchClear"]()}
        />
      </div>
      {first && spec.canValidate ? (
        <section
          style={BANNER}
          aria-label={m["functional.client.remaining"]({
            count: remaining.length,
            group: first.title,
          })}
        >
          <Icon name="rate_review" size={22} style={{ color: "var(--ko-amber-text)" }} />
          <div style={{ flex: 1, minInlineSize: 0, display: "grid", lineHeight: 1.35 }}>
            <strong style={{ ...STRONG, fontSize: 15 }}>
              {m["functional.client.remaining"]({ count: remaining.length, group: first.title })}
            </strong>
            <span style={{ ...MUTED, fontSize: 14, color: "var(--ko-text)" }}>
              {m["functional.client.remainingLead"]()}
            </span>
          </div>
          <Button variant="primary" onClick={() => onOpen(first.id)}>
            {m["functional.client.continue"]()}
          </Button>
        </section>
      ) : null}
      {spec.signature || (allDone && spec.canSign) ? (
        <SignBanner spec={spec} onSign={onSign} m={m} />
      ) : allDone ? (
        <section role="status" style={DONE}>
          <Icon name="check_circle" size={22} style={{ color: "var(--ko-green-text)" }} />
          <div style={{ flex: 1, minInlineSize: 0, display: "grid", gap: 2 }}>
            <strong style={{ ...STRONG, fontSize: 15 }}>
              {m["functional.client.allValidated"]({ count: spec.groups.length })}
            </strong>
            <span style={{ fontSize: 14 }}>{m["functional.client.allValidatedLead"]()}</span>
          </div>
        </section>
      ) : null}
      {shown.length === 0 && query ? (
        <div role="status" style={{ flex: 1, display: "grid", placeContent: "center" }}>
          <SearchNoResults
            title={m["functional.client.none"]({ query })}
            description={m["functional.client.noneLead"]()}
            askLabel={m["functional.client.ask"]()}
            onAsk={onAsk}
            clearLabel={m["functional.client.searchClear"]()}
            onClear={() => onPlace(CLIENT_HOME)}
          />
        </div>
      ) : (
        <>
          <div style={FIT}>
            <Table
              className="ko-table--list ko-table--stack"
              label={m["functional.client.table"]()}
              rows={shown.slice((view.page - 1) * 10, view.page * 10)}
              rowKey={(group) => group.id}
              onRowClick={(group) => onOpen(group.id)}
              columns={[
                {
                  id: "group",
                  header: m["functional.client.colGroup"](),
                  cell: (group) => (
                    <span
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        lineHeight: 1.35,
                        paddingBlock: "1px 0",
                      }}
                    >
                      <strong style={{ ...ELLIPSIS, ...STRONG }}>{group.title}</strong>
                      <span style={{ ...MUTED, ...ELLIPSIS, fontSize: 14 }}>
                        {group.description}
                      </span>
                    </span>
                  ),
                },
                {
                  id: "content",
                  header: m["functional.client.colContent"](),
                  width: "186px",
                  cell: (group) => (
                    <span style={{ ...MUTED, fontSize: 14 }}>
                      {m["functional.client.features"]({ count: group.features.length })}
                    </span>
                  ),
                },
                {
                  id: "state",
                  header: m["functional.client.colState"](),
                  width: "200px",
                  cell: (group) => <StateWord state={group.state} m={m} />,
                },
                {
                  id: "open",
                  header: (
                    <span className="ko-visually-hidden">{m["functional.client.colOpen"]()}</span>
                  ),
                  width: "50px",
                  cell: () => (
                    <Icon
                      name="chevron_right"
                      size={20}
                      directional
                      className="ko-table__chevron"
                    />
                  ),
                },
              ]}
            />
          </div>
          <Pagination
            total={view.total}
            page={view.page}
            onPageChange={(next) => onPlace(withListState(CLIENT_HOME, { page: next, query }))}
            labels={{
              navigation: m["functional.client.pages"](),
              previous: m["functional.page.previous"](),
              next: m["functional.page.next"](),
              page: (number: number) => m["functional.page.page"]({ page: number }),
            }}
            formatRange={(range) => m["functional.page.range"](range)}
          />
        </>
      )}
    </div>
  );
}
