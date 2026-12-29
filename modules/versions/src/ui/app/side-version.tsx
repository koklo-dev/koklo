import { useModuleHost } from "@koklo/shell";
import { Button, Tabs, useFormat } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useId, useState } from "react";
import { hasChangesTab, placeAmong, signed } from "../../domain/page.ts";
import type { VersionPage } from "../../operations/specs.ts";
import { ElementsTable } from "./elements.tsx";
import { type Messages, StatePill } from "./parts.tsx";
import { BOX, CARD_HEAD, CARD_TITLES, GOAL, H1, H2, LEAD, TITLE } from "./styles.ts";

/** A tab's panel: the page's blocks, 24 px apart as elsewhere on the page. */
const PANEL: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 24,
  marginBlockStart: 8,
};
/** The card "Elle avance à côté de v0.1.0": a little tighter than the card of what comes next. */
const CARD: CSSProperties = { ...BOX, padding: "18px 20px" };
/** The button that follows the version on the desktop: the board's outlined button, on the card's end side. */
const FOLLOW: CSSProperties = { alignSelf: "center", background: "transparent" };

/** `v0.1.0 et v0.2.0`, `v0.1.0, v0.2.0 et v0.3.0`, in the reader's language. */
function listOf(numbers: readonly string[], locale: string, m: Messages): string {
  const names = numbers.map((number) => m["versions.trail.version"]({ version: number }));
  return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(names);
}

/**
 * The line under a version's number (KO-602): when it was opened and beside which versions, then its goal when it has
 * one, else the version it starts from.
 */
export function openedLine(page: VersionPage, m: Messages, locale: string, day: string): string {
  const { lower, below } = placeAmong(page.version.number, page.versions);
  const opened =
    lower.length === 0
      ? m["versions.side.opened"]({ date: day })
      : lower.length === 1
        ? m["versions.side.openedDuring"]({ date: day, version: lower[0] ?? "" })
        : m["versions.side.openedWith"]({ date: day, versions: listOf(lower, locale, m) });
  const then = page.version.goal
    ? page.version.goal
    : below
      ? signed(below.state)
        ? m["versions.side.fromSigned"]({ version: below.number })
        : m["versions.side.from"]({ version: below.number })
      : "";
  return then ? `${opened} ${then}` : opened;
}

/** The tab a version's page shows (KO-607): its content, or its changes since the version below, in its address. */
export type VersionTab = "content" | "changes";

export interface TabsProps {
  /** The tab shown. */
  readonly tab: VersionTab;
  /** Another tab picked: the window's address follows it. */
  onTab(tab: VersionTab): void;
  /** The Changes tab's panel (KO-607): the list of what changes, or the before/after of one element. */
  readonly changes: ReactNode;
}

/**
 * The tabs "Contenu" and "Changements depuis v0.1.0" of a version's page (KO-602), once a lower version exists and the
 * version is framed; KO-607 fills the second. Without them, the content alone.
 */
export function VersionTabs({
  page,
  tab,
  onTab,
  changes,
  children,
  m,
}: TabsProps & {
  page: VersionPage;
  children: ReactNode;
  m: Messages;
}) {
  const { below } = placeAmong(page.version.number, page.versions);
  if (!below || !hasChangesTab(page.version.state, below)) return <>{children}</>;
  return (
    <Tabs
      label={m["versions.tabs.label"]({ version: page.version.number })}
      appearance="segmented"
      listClassName="ko-segmented--large ko-segmented--page"
      value={tab}
      onValueChange={(value) => onTab(value === "changes" ? "changes" : "content")}
      items={[
        {
          value: "content",
          label: m["versions.tabs.content"](),
          content: <div style={PANEL}>{children}</div>,
        },
        {
          value: "changes",
          label: m["versions.tabs.changes"]({ version: below.number }),
          content: <div style={PANEL}>{changes}</div>,
        },
      ]}
    />
  );
}

type Said = { readonly text: string; readonly refused: boolean } | null;

/**
 * Asks the desktop to follow the version (`versions.follow`, KO-603), then says what happened; the desktop, its badge
 * and this window read again.
 */
function useFollow(number: string, m: Messages) {
  const host = useModuleHost();
  const [following, setFollowing] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const follow = () => {
    setFollowing(true);
    setSaid(null);
    host
      .call("versions.follow", { projectId: host.projectId, version: number })
      .then(
        () => {
          setSaid({ text: m["versions.side.followed"]({ version: number }), refused: false });
          host.changed?.();
        },
        (error: unknown) =>
          setSaid({
            text:
              host.proposalErrorText(error) ?? m["versions.side.followFailed"]({ version: number }),
            refused: true,
          }),
      )
      .finally(() => setFollowing(false));
  };
  return { following, said, follow };
}

/** "Elle avance à côté de v0.1.0": the version moves beside the current one, and is submitted on its own. */
function BesideCard({ page, current, m }: { page: VersionPage; current: string; m: Messages }) {
  const titleId = useId();
  const number = page.version.number;
  const { following, said, follow } = useFollow(number, m);
  // The desktop already follows it (KO-603): the card says so in place of the button.
  const followed = useModuleHost().version === number;
  const client = page.client?.firstName ?? m["versions.client.fallbackName"]();
  return (
    <section style={CARD} aria-labelledby={titleId}>
      <div style={CARD_HEAD}>
        <div style={CARD_TITLES}>
          <h2 id={titleId} style={H2}>
            {m["versions.side.besideTitle"]({ version: current })}
          </h2>
          <p style={LEAD}>{m["versions.side.besideText"]({ client })}</p>
        </div>
        {followed ? null : (
          <Button style={FOLLOW} onClick={follow} disabled={following}>
            {m["versions.side.follow"]({ version: number })}
          </Button>
        )}
      </div>
      {followed && !said ? (
        <p role="status" style={LEAD}>
          {m["versions.side.following"]({ version: number })}
        </p>
      ) : said ? (
        <p role={said.refused ? "alert" : "status"} style={LEAD}>
          {said.text}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The page of a version beside the current one (boards FinParV3, FinVersionsSuivante, KO-602): its number and state, when
 * it was opened and what it starts from, the tabs once it can be compared, the card that says it moves beside the
 * current version with the button that follows it on the desktop, and the elements planned for it.
 */
export function SideVersion({
  page,
  tabs,
  m,
}: {
  page: VersionPage;
  tabs: TabsProps;
  m: Messages;
}) {
  const format = useFormat();
  const { locale } = format;
  const number = page.version.number;
  const day = format.date(page.version.createdAt, { day: "numeric", month: "long" });
  const current = placeAmong(number, page.versions).current?.number;
  return (
    <>
      <div>
        <div style={TITLE}>
          <h1 style={H1}>{m["versions.trail.version"]({ version: number })}</h1>
          <StatePill m={m} state={page.version.state} />
        </div>
        <p style={GOAL}>{openedLine(page, m, locale, day)}</p>
      </div>
      <VersionTabs page={page} {...tabs} m={m}>
        {current ? <BesideCard page={page} current={current} m={m} /> : null}
        <ElementsTable version={number} m={m} />
      </VersionTabs>
    </>
  );
}
