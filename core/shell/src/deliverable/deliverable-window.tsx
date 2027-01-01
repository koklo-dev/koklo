import { DELIVERABLE_NO_GROUP, type DeliverableGroups, type DeliverableOverview } from "@koklo/kit";
import {
  Button,
  DeliverableHeader,
  DeliverableSectionPicker,
  DeliverableStatus,
  EmptyState,
  DeliverableGroups as GroupsTable,
  SearchField,
  SkeletonList,
  useFormat,
} from "@koklo/ui";
import { type ReactNode, useCallback, useMemo, useRef } from "react";
import { WindowBreadcrumb, type WindowCrumb } from "../components/window-breadcrumb.tsx";
import { WindowSidebarSection } from "../components/window-sidebar-section.tsx";
import { type ShellMessages, shellMessagesFor } from "../i18n.ts";
import { type ModuleHost, useModuleHost } from "../module-host.tsx";
import { useShell } from "../shell-context.tsx";
import type { AppWindowProps } from "../types.ts";
import {
  type DeliverableAddress,
  deliverablePath,
  groupSegment,
  readDeliverableAddress,
} from "./address.ts";
import {
  type Call,
  type End,
  Failed,
  ItemPage,
  ItemsPage,
  Page,
  paginationOf,
  rangeOf,
  SearchPage,
  type Section,
  versionInput,
  viewOf,
  type Words,
} from "./pages.tsx";
import { useRead } from "./use-read.ts";
import type { DeliverableKinds, DeliverableTranslate, DeliverableView } from "./view.ts";

export interface DeliverableWindowProps extends AppWindowProps {
  readonly view: DeliverableView;
  /** The module's words (`deliverableTranslate(bindMessages(messages, locale))`). */
  readonly t: DeliverableTranslate;
  /** The section kinds the module draws (`diagram`, `summary`). */
  readonly kinds?: DeliverableKinds;
  /**
   * `Proposer avec Koklo`: shown to a person who may write the deliverable, where the module gives it (KO-1305 plugs
   * Koklo's proposal here).
   */
  readonly onPropose?: () => void;
  /** Adds an item by hand to a section whose view names its `create` label (in the open group, or none). */
  readonly onCreate?: (section: string, group: string | null) => void;
  /** Changes an item by hand, from its page, in a section whose view is `editable`. */
  readonly onEdit?: (section: string, group: string | null, id: string) => void;
}

const REVIEW_APP = "review";

/**
 * Any deliverable's window (KO-1303, boards FinDonneesTables, FinDonneesGroupe, FinDonneesTable, FinDonneesYaml,
 * FinTechniqueEnv), one window, one block: its sections in the window's sidebar with their counts, a section's groups
 * under it only while it is open; the trail app › section › group › item in the title bar; on the page a section's
 * groups, a group's items 8 a page, or an item's sheet and its exact file. It reads the module's generated operations
 * (`<module>.overview`, `.groups`, `.items`, `.item`) and asks `kinds` for the sections that are not lists.
 */
export function DeliverableWindow({
  path,
  navigate,
  view,
  t,
  kinds = {},
  onPropose,
  onCreate,
  onEdit,
}: DeliverableWindowProps) {
  const host = useModuleHost();
  const { openApp, hasApp, openPanel } = useShell();
  const format = useFormat();
  const m = useMemo(() => shellMessagesFor(format.locale), [format.locale]);
  const app = t(view.title);
  const address = readDeliverableAddress(path);
  const canRead = host.can(`${view.module}.read`);
  const call = useCallback(
    <Output,>(operation: string, input: Record<string, unknown> = {}) =>
      host.call<Output>(`${view.module}.${operation}`, { projectId: host.projectId, ...input }),
    [host, view.module],
  );
  const overview = useRead(host, canRead ? `overview@${host.version ?? ""}` : undefined, () =>
    call<DeliverableOverview>("overview", host.version ? { version: host.version } : {}),
  );
  const data = overview.value;
  const sections = data?.sections ?? [];
  const section = sections.find((item) => item.id === address.section) ?? sections[0];
  // The lists hold the items of the version the desktop follows, as the counts do; every item without versions.
  const version = host.version ?? data?.version ?? undefined;
  const grouped = section?.kind === "list" && !section.flat;
  const groupsKey = section && grouped ? `groups:${section.id}@${version ?? ""}` : undefined;
  const groups = useRead(host, groupsKey, () =>
    call<DeliverableGroups>("groups", { section: section?.id, ...versionInput(version) }),
  );
  const groupList = groupsKey && groups.readFor === groupsKey ? groups.value : undefined;
  const words: Words = { m, t, app, module: view.module };
  // The search swaps the page under the field while the person types: the field that comes with it keeps the focus.
  const typing = useRef(false);

  if (!canRead || overview.error === "kit.error.forbidden") {
    return (
      <Page>
        <EmptyState
          title={m["shell.deliverable.forbidden"]({ app })}
          description={m["shell.deliverable.forbiddenHint"]()}
        />
      </Page>
    );
  }
  if (!data) {
    return (
      <Page>
        {overview.error ? (
          <Failed words={words} onRetry={overview.reload} />
        ) : (
          <SkeletonList label={m["shell.deliverable.loading"]({ app })} />
        )}
      </Page>
    );
  }

  const go = (next: Partial<DeliverableAddress>, replace = false) => {
    typing.current = false;
    navigate(deliverablePath(next), replace ? { replace: true } : undefined);
  };
  const nav: Navigation = {
    go,
    openSection: (id) => go({ section: id }),
    openGroup: (group) => go({ section: section?.id, group }),
    openItem: (sectionId, group, id) =>
      go({ section: sectionId, group: groupSegment(group), item: id }),
  };
  const sectionTitle = (item: Section) => t(viewOf(view, item.id)?.title ?? item.id);
  const createLabel = section ? viewOf(view, section.id)?.create : undefined;
  const openGroup = address.group && address.group !== DELIVERABLE_NO_GROUP ? address.group : null;
  const end: End = {
    status: statusOf(data, m, format.date),
    actions: (
      <>
        {data.toReview > 0 && hasApp(REVIEW_APP) ? (
          <Button size="sm" onClick={() => openApp(REVIEW_APP, `/deliverable/${view.deliverable}`)}>
            {m["shell.deliverable.review"]({ count: data.toReview })}
          </Button>
        ) : null}
        {data.canWrite && onPropose && data.items > 0 ? (
          <ProposeButton words={words} onPropose={onPropose} quiet />
        ) : null}
        {data.canWrite && onCreate && createLabel && section && !address.item && !address.query ? (
          <Button size="sm" icon="add" onClick={() => onCreate(section.id, openGroup)}>
            {t(createLabel)}
          </Button>
        ) : null}
      </>
    ),
    search:
      section?.kind === "list" ? (
        <SearchField
          value={address.query}
          onChange={(query) => {
            go({ section: section.id, query }, true);
            typing.current = true;
          }}
          focusOnMount={typing.current}
          label={m["shell.deliverable.search"]({ app })}
          placeholder={m["shell.deliverable.search"]({ app })}
          clearLabel={m["shell.deliverable.searchClear"]()}
        />
      ) : null,
  };
  const page = section ? (
    <SectionPage
      host={host}
      call={call}
      view={view}
      overview={data}
      section={section}
      groups={groupList}
      groupsRead={groups}
      version={version}
      address={address}
      kinds={kinds}
      words={words}
      end={end}
      nav={nav}
      onPropose={onPropose}
      onEdit={onEdit}
      onAsk={() => openPanel("koklo")}
    />
  ) : (
    <EmptyState title={m["shell.deliverable.kindMissing"]()} />
  );

  return (
    <>
      <WindowBreadcrumb
        label={m["shell.deliverable.trail"]({ app })}
        items={trailOf({ app, section, grouped, groupList, address, words, nav, sectionTitle })}
      />
      <WindowSidebarSection
        label={m["shell.deliverable.sections"]({ app })}
        hideLabel
        entries={sections.map((item) => {
          const open = item.id === section?.id;
          const listed = item.kind === "list" && !item.flat;
          return {
            id: item.id,
            label: sectionTitle(item),
            icon: viewOf(view, item.id)?.icon ?? "article",
            ...(listed ? { count: item.items } : {}),
            current: open && !(listed && address.group),
            onSelect: () => nav.openSection(item.id),
            ...(open && listed && groupList
              ? {
                  children: groupList.groups.map((entry) => ({
                    id: `${item.id}/${entry.id}`,
                    label: entry.title,
                    count: entry.count,
                    current: entry.id === address.group,
                    onSelect: () => nav.openGroup(entry.id),
                  })),
                }
              : {}),
          };
        })}
      />
      <Page>
        {sections.length > 1 ? (
          <DeliverableSectionPicker
            label={m["shell.deliverable.picker"]()}
            value={section?.id ?? ""}
            options={sections.map((item) => ({ value: item.id, label: sectionTitle(item) }))}
            onChange={nav.openSection}
          />
        ) : null}
        {overview.error ? <Failed words={words} onRetry={overview.reload} /> : null}
        {page}
      </Page>
    </>
  );
}

interface Navigation {
  go(next: Partial<DeliverableAddress>, replace?: boolean): void;
  openSection(id: string): void;
  openGroup(group: string): void;
  openItem(section: string, group: string | null, id: string): void;
}

/** The trail: app › section › group › item (the item's key, as the boards write it). */
function trailOf({
  app,
  section,
  grouped,
  groupList,
  address,
  words,
  nav,
  sectionTitle,
}: {
  app: string;
  section: Section | undefined;
  grouped: boolean;
  groupList: DeliverableGroups | undefined;
  address: DeliverableAddress;
  words: Words;
  nav: Navigation;
  sectionTitle(section: Section): string;
}): WindowCrumb[] {
  const group = address.group;
  const groupTitle =
    group === DELIVERABLE_NO_GROUP
      ? words.m["shell.deliverable.noGroup"]()
      : (groupList?.groups.find((item) => item.id === group)?.title ?? group);
  return [
    { id: "app", label: app, onSelect: () => nav.go({}) },
    ...(section
      ? [
          {
            id: "section",
            label: sectionTitle(section),
            onSelect: () => nav.openSection(section.id),
          },
        ]
      : []),
    ...(section && grouped && group && groupTitle
      ? [
          {
            id: "group",
            label: groupTitle,
            onSelect: () =>
              nav.go({ section: section.id, group, page: address.item ? address.page : 1 }),
          },
        ]
      : []),
    ...(address.item && !address.query ? [{ id: "item", label: address.item }] : []),
  ];
}

/** The deliverable's state for the version: frozen (and when), set aside, or nothing while it is open. */
function statusOf(
  data: DeliverableOverview,
  m: ShellMessages,
  date: (value: string, options: Intl.DateTimeFormatOptions) => string,
): ReactNode {
  if (!data.version) return null;
  if (data.state === "frozen") {
    return (
      <DeliverableStatus
        tone="frozen"
        label={m["shell.deliverable.frozen"]({
          date: data.frozenAt ? date(data.frozenAt, { day: "numeric", month: "short" }) : "",
          version: data.version,
        })}
      />
    );
  }
  if (data.state === "dismissed") {
    return (
      <DeliverableStatus
        tone="dismissed"
        label={m["shell.deliverable.dismissed"]({ version: data.version })}
      />
    );
  }
  return null;
}

function ProposeButton({
  words,
  onPropose,
  quiet = false,
}: {
  words: Words;
  onPropose(): void;
  quiet?: boolean;
}) {
  return quiet ? (
    <Button
      size="sm"
      variant="quiet"
      className="ko-button--koklo-text"
      icon="auto_awesome"
      onClick={onPropose}
    >
      {words.m["shell.deliverable.propose"]()}
    </Button>
  ) : (
    <Button variant="koklo" icon="auto_awesome" onClick={onPropose}>
      {words.m["shell.deliverable.propose"]()}
    </Button>
  );
}

/** The page of the section shown: its kind's, the search, an item, a list of items, or its groups. */
function SectionPage({
  host,
  call,
  view,
  overview,
  section,
  groups,
  groupsRead,
  version,
  address,
  kinds,
  words,
  end,
  nav,
  onPropose,
  onEdit,
  onAsk,
}: {
  host: ModuleHost;
  call: Call;
  view: DeliverableView;
  overview: DeliverableOverview;
  section: Section;
  groups: DeliverableGroups | undefined;
  groupsRead: { error: string | undefined; reload(): void };
  version: string | undefined;
  address: DeliverableAddress;
  kinds: DeliverableKinds;
  words: Words;
  end: End;
  nav: Navigation;
  onPropose: (() => void) | undefined;
  onEdit: DeliverableWindowProps["onEdit"];
  onAsk(): void;
}) {
  const { m, t, app } = words;
  const shown = viewOf(view, section.id) ?? { id: section.id, icon: "article", title: section.id };
  const title = t(shown.title);
  const head = (
    <DeliverableHeader
      title={title}
      subtitle={
        shown.lead ? t(shown.lead, { items: section.items, groups: section.groups }) : undefined
      }
      {...end}
    />
  );
  const grouped = section.kind === "list" && !section.flat;
  const group = address.group;
  const list = { host, call, section, shown, words, end };

  if (section.kind !== "list") {
    const Kind = kinds[section.kind];
    return (
      <>
        {head}
        {Kind ? (
          <Kind
            module={view.module}
            section={shown}
            overview={overview}
            version={version}
            t={t}
            call={call}
            openItem={nav.openItem}
            openSection={nav.openSection}
          />
        ) : (
          <EmptyState title={m["shell.deliverable.kindMissing"]()} />
        )}
      </>
    );
  }
  if (overview.items === 0 && overview.sections.every((item) => item.groups === 0)) {
    return (
      <>
        {head}
        <EmptyState
          title={m["shell.deliverable.empty"]({ app })}
          description={
            overview.canWrite
              ? m["shell.deliverable.emptyHint"]()
              : m["shell.deliverable.emptyReadOnly"]()
          }
          actions={
            overview.canWrite && onPropose ? (
              <ProposeButton words={words} onPropose={onPropose} />
            ) : null
          }
        />
      </>
    );
  }
  if (address.query) {
    return (
      <SearchPage
        key={`${section.id}?${address.query}`}
        {...list}
        groups={groups}
        version={version}
        address={address}
        onPage={(found) => nav.go({ section: section.id, query: address.query, found })}
        onOpen={(row) => nav.openItem(section.id, row.group, row.id)}
        onClear={() => nav.openSection(section.id)}
        onAsk={onAsk}
      />
    );
  }
  if (address.item) {
    return (
      <ItemPage
        key={`${section.id}/${address.item}`}
        {...list}
        id={address.item}
        yaml={address.yaml}
        onView={(yaml) => nav.go({ ...address, yaml }, true)}
        onEdit={
          onEdit && shown.editable
            ? () =>
                onEdit(
                  section.id,
                  grouped && group !== DELIVERABLE_NO_GROUP ? (group ?? null) : null,
                  address.item as string,
                )
            : undefined
        }
        onBack={() =>
          nav.go({ section: section.id, group: grouped ? group : undefined, page: address.page })
        }
        backLabel={
          grouped
            ? m["shell.deliverable.backToGroup"]()
            : m["shell.deliverable.backToSection"]({ section: title })
        }
      />
    );
  }
  if (!grouped || group) {
    const known = groups?.groups.find((item) => item.id === group);
    return (
      <ItemsPage
        key={`${section.id}/${group ?? ""}`}
        {...list}
        group={grouped ? (group ?? DELIVERABLE_NO_GROUP) : undefined}
        groupTitle={known?.title}
        groupDescription={known?.description}
        version={version}
        page={address.page}
        onPage={(page) => nav.go({ section: section.id, group, page })}
        onOpen={(row) =>
          nav.go({
            section: section.id,
            group: group ?? DELIVERABLE_NO_GROUP,
            item: row.id,
            page: address.page,
          })
        }
        onBack={grouped ? () => nav.openSection(section.id) : undefined}
      />
    );
  }
  return (
    <>
      {head}
      {groups ? (
        <GroupsPage groups={groups} title={title} words={words} onOpen={nav.openGroup} />
      ) : groupsRead.error ? (
        <Failed words={words} onRetry={groupsRead.reload} />
      ) : (
        <SkeletonList label={m["shell.deliverable.loading"]({ app })} />
      )}
    </>
  );
}

/** A section's groups (board FinDonneesTables), and the items in none as one more row. */
function GroupsPage({
  groups,
  title,
  words,
  onOpen,
}: {
  groups: DeliverableGroups;
  title: string;
  words: Words;
  onOpen(group: string): void;
}) {
  const { m } = words;
  if (groups.groups.length === 0 && groups.ungrouped === 0) {
    return <EmptyState title={m["shell.deliverable.sectionEmpty"]({ section: title })} />;
  }
  const none =
    groups.ungrouped > 0
      ? [
          {
            id: DELIVERABLE_NO_GROUP,
            title: m["shell.deliverable.noGroup"](),
            description: m["shell.deliverable.noGroupHint"](),
            count: groups.ungrouped,
          },
        ]
      : [];
  return (
    <GroupsTable
      groups={[...groups.groups, ...none]}
      labels={{
        table: m["shell.deliverable.groupsTable"]({ section: title }),
        group: m["shell.deliverable.group"](),
        content: m["shell.deliverable.content"](),
        count: m["shell.deliverable.count"](),
        open: m["shell.deliverable.open"](),
        range: rangeOf(m),
        pagination: paginationOf(m),
      }}
      onOpen={onOpen}
    />
  );
}
