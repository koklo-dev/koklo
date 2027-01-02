import type { ClientDesktop as ClientDesktopData, Me, ProjectStage, Role } from "@koklo/contract";
import { operationErrorOf } from "@koklo/contract/client";
import {
  type AnyModule,
  type ClientAttention,
  type ClientGroupDefinition,
  type Formatter,
  reachedJourneyEvents,
  stageReached,
} from "@koklo/kit";
import {
  type Crumb,
  Shell,
  type ShellAppStatus,
  type ShellClientDesktop,
  type ShellWaitingItem,
  type WindowsParams,
} from "@koklo/shell";
import { useFormat } from "@koklo/ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { type ReactNode, useCallback, useMemo } from "react";
import { SignInFrame } from "../account/sign-in-screen.tsx";
import { firstNameOf, personOf } from "../account/welcome-screen.tsx";
import { ClientKokloUnavailable } from "../koklo/client-card.tsx";
import { KokloChat } from "../koklo/koklo-chat.tsx";
import { callOperation, orpc } from "../lib/api.ts";
import { useConnection } from "../lib/connection.ts";
import { dependentsOf, useProjectEvents } from "../lib/events.ts";
import { useLocale, useMessages, useTranslate, type WebMessages } from "../lib/i18n.tsx";
import { useProposalErrorText, useProposalLabels } from "../lib/proposal-labels.ts";
import { sharedQuery } from "../lib/shared-reads.ts";
import { clientDesktopModules, clientGroupStage } from "./client-modules.ts";
import { DesktopContext, type DesktopContextValue } from "./desktop-context.tsx";
import { useIdeaBar } from "./idea-bar.ts";
import { useDropStrayPage } from "./stray-page.ts";
import {
  appearanceKey,
  parseAppearance,
  ROLE_LABELS,
  useAccount,
  useModuleSearch,
  useNotifications,
  usePersonSetting,
  useSwitchOrganization,
} from "./top-bar-services.ts";
import { clientSettingsModule } from "./web-modules.ts";
import { useWorkspaceModules } from "./workspace-modules.ts";

type DesktopProject = ClientDesktopData["projects"][number];

const firstOf = (name: string) => firstNameOf(name, "");

/**
 * What her role holds, as the template's roles say it (ADR 0006): a Client reads, comments, validates, plays her
 * acceptance trials and signs their report (`clientTry`, `sign`, KO-1012), a Viewer (the Business role) reads only; both read what the modules keep for the client side (`<module>.clientRead`: her
 * `Avancement`, KO-912, the summaries of the team's documents, KO-1307). The windows ask it to show their controls; the
 * server decides again on every call.
 */
export const clientCanOf = (role: Role | undefined) => (permission: string) =>
  (role === "business"
    ? /\.(read|clientRead)$/
    : /\.(read|clientRead|comment|validate|clientTry|sign)$/
  ).test(permission);

/** The version prepared after one she signed (`release` of `desktop.get`, KO-608). */
export type ClientRelease = DesktopProject["release"];

/**
 * Her acceptance campaign as `acceptance.clientWindow` reads it (KO-1012): the host knows only these facts, not the
 * module. Null before the team opened one, or without the Acceptance app.
 */
export type ClientTrials = {
  readonly state: "open" | "sent" | "signed" | "refused";
  readonly played: number;
  readonly total: number;
  readonly note: string;
} | null;

/**
 * The six steps in her words, the one the project stands at, and the line under the first one. For a version prepared
 * after one she signed (KO-608, board FinMarieCeQuiChangeBureau), the first step says which version is live (or signed)
 * and the preparation says which version it prepares.
 */
export function journeyOf(
  m: WebMessages,
  stage: ProjectStage,
  facts: {
    contact: string | null;
    publishedOn: string | null;
    release?: ClientRelease;
    trials?: ClientTrials;
  },
): NonNullable<ShellClientDesktop["journey"]> {
  const stages = [
    "idea",
    "framing",
    "validation",
    "construction",
    "acceptance",
    "delivery",
  ] as const satisfies readonly ProjectStage[];
  const release = facts.release;
  const meta = release
    ? release.live
      ? m["web.clientDesktop.meta.signedLive"]({ version: release.signed })
      : m["web.clientDesktop.meta.signed"]({ version: release.signed })
    : facts.publishedOn
      ? m["web.clientDesktop.meta.published"]({ date: facts.publishedOn })
      : facts.contact
        ? m["web.clientDesktop.meta.with"]({ name: firstOf(facts.contact) })
        : "";
  const preparing = release ? m["web.clientDesktop.meta.next"]({ version: release.version }) : "";
  // While she plays (KO-1012, board FinMarieEssais): the building is finished, her trials counted.
  const trials = stage === "acceptance" ? (facts.trials ?? null) : null;
  return {
    label: m["web.clientDesktop.journey"](),
    current: stages.indexOf(stage),
    steps: stages.map((id, index) => ({
      id,
      label: m[`web.clientDesktop.stage.${id}`](),
      ...(index === 0 && meta ? { meta } : {}),
      ...(id === "framing" && preparing ? { meta: preparing } : {}),
      ...(id === "construction" && trials ? { meta: m["web.clientDesktop.meta.built"]() } : {}),
      ...(id === "acceptance" && trials
        ? {
            meta: m["web.clientDesktop.meta.trials"]({
              played: trials.played,
              total: trials.total,
            }),
          }
        : {}),
    })),
  };
}

/** What the lead sentence says: where the project stands and whether something waits for her. */
function leadOf(
  m: WebMessages,
  stage: ProjectStage,
  facts: {
    contact: string | null;
    agency: string;
    project: string;
    waiting: boolean;
    release?: ClientRelease;
    trials?: ClientTrials;
  },
): string {
  const release = facts.release;
  if (stage === "acceptance" && facts.trials && facts.trials.state !== "signed") {
    return m["web.clientDesktop.lead.acceptanceTrials"]({
      played: facts.trials.played,
      total: facts.trials.total,
    });
  }
  if (release && stage === "framing") {
    return release.live
      ? m["web.clientDesktop.lead.nextLive"]({ version: release.version })
      : m["web.clientDesktop.lead.nextSigned"](release);
  }
  if (release && stage === "validation") {
    return release.live
      ? m["web.clientDesktop.lead.nextValidationLive"]({ version: release.version })
      : m["web.clientDesktop.lead.nextValidation"]({ version: release.version });
  }
  if (stage === "idea") {
    if (facts.waiting) {
      return m["web.clientDesktop.lead.ideaWaiting"]({
        contact: facts.contact ? firstOf(facts.contact) : "",
      });
    }
    return facts.contact
      ? m["web.clientDesktop.lead.idea"]({ contact: firstOf(facts.contact) })
      : m["web.clientDesktop.lead.ideaTeam"]();
  }
  if (stage === "framing") {
    return m["web.clientDesktop.lead.framing"]({ agency: facts.agency, project: facts.project });
  }
  if (stage === "validation") {
    return m["web.clientDesktop.lead.validation"]({ project: facts.project });
  }
  return m[`web.clientDesktop.lead.${stage}`]();
}

/** What the "waiting" card says when it holds nothing, by where the project stands. */
function emptyTextOf(m: WebMessages, stage: ProjectStage, release?: ClientRelease): string {
  if (release && stage === "framing") {
    return m["web.clientDesktop.waiting.emptyNext"]({ version: release.version });
  }
  if (stage === "idea" || stage === "framing" || stage === "validation") {
    return m["web.clientDesktop.waiting.emptyBefore"]();
  }
  return stage === "delivery"
    ? m["web.clientDesktop.waiting.emptyLive"]()
    : m["web.clientDesktop.waiting.emptyBuilding"]();
}

/** The line under the "Votre projet" tile, from where the project stands. */
function projectLineOf(
  m: WebMessages,
  stage: ProjectStage,
  waiting: boolean,
  release?: ClientRelease,
): string {
  if (release && stage === "framing") {
    return m["web.clientDesktop.line.next"]({ version: release.version });
  }
  if (stage === "idea") {
    return waiting ? m["web.clientDesktop.line.ideaWaiting"]() : m["web.clientDesktop.line.idea"]();
  }
  if (stage === "framing") return m["web.clientDesktop.line.framing"]();
  return stage === "validation"
    ? m["web.clientDesktop.line.validation"]()
    : m["web.clientDesktop.line.built"]();
}

/** A group's reads of what waits for her: one, or several (the Design's charte and screens, KO-808). */
const attentionsOf = (
  attention: ClientAttention | readonly ClientAttention[],
): readonly ClientAttention[] =>
  Array.isArray(attention) ? attention : [attention as ClientAttention];

/** An app that says what it waits for (`apps[].client.attention`), and the module it comes from. */
export interface AttentionSource {
  readonly appId: string;
  readonly attention: ClientAttention;
}

/**
 * The apps of the modules enabled in her space that declare an `attention`: the host knows nothing else of them. A
 * group that joins another app's window (`clientGroup`, KO-507) asks in that app's name, once the project reached its
 * stage; its line opens that window.
 */
export function attentionSourcesOf(
  workspace: readonly AnyModule[],
  enabled: readonly string[],
  stage: ProjectStage = "idea",
): readonly AttentionSource[] {
  const mine = workspace.filter((module) => enabled.includes(module.id));
  const shared = new Set(
    mine.flatMap((module) => (module.apps ?? []).flatMap((app) => (app.client ? [app.id] : []))),
  );
  const reached = stageReached(stage);
  const groupSources = (group: ClientGroupDefinition | undefined): AttentionSource[] =>
    group?.attention && shared.has(group.joins) && reached(group.stage ?? "idea")
      ? attentionsOf(group.attention).map((attention) => ({ appId: group.joins, attention }))
      : [];
  return mine.flatMap((module) =>
    (module.apps ?? []).flatMap((app) => [
      ...(app.client?.attention ? [{ appId: app.id, attention: app.client.attention }] : []),
      ...groupSources(app.clientGroup),
    ]),
  );
}

const NO_WAITING: readonly ShellWaitingItem[] = [];
const flatten = (results: readonly { data?: readonly ShellWaitingItem[] }[]) =>
  results.flatMap((result) => result.data ?? NO_WAITING);

/**
 * What waits for her, from the apps' own words: each app that declares an `attention` is asked through its read
 * operation, but only when she holds the verb it is about (a Viewer is not asked), and a failed read says nothing
 * rather than retrying (the card shows what it has). The team may answer while her desktop is open: it reads again now
 * and then, and when she comes back to the tab.
 */
export function useWaitingItems(
  projectId: string | undefined,
  sources: readonly AttentionSource[],
  can: (permission: string) => boolean,
  locale: string,
): readonly ShellWaitingItem[] {
  return useQueries({
    queries: sources.map(({ appId, attention }) => ({
      queryKey: ["attention", appId, attention.operation, projectId, locale],
      enabled: projectId !== undefined && can(attention.permission),
      retry: false,
      queryFn: async (): Promise<readonly ShellWaitingItem[]> => {
        const [output, mapper] = await Promise.all([
          callOperation<unknown>(attention.operation, { projectId }),
          attention.load(),
        ]);
        return mapper.default(output, locale).map((item) => ({ ...item, app: appId }));
      },
      refetchInterval: 30_000,
      refetchOnWindowFocus: true,
    })),
    combine: flatten,
  });
}

/** What her desktop page says, from where the project stands: the same for the real desktop and the demo of /dev/shell. */
export function clientDesktopOf(
  m: WebMessages,
  format: Pick<Formatter, "date">,
  facts: {
    firstName: string;
    stage: ProjectStage;
    contact: string | null;
    agency: string;
    project: string;
    ideaPublishedAt: string | null;
    waiting: readonly ShellWaitingItem[];
    /** The version prepared after one she signed (KO-608). */
    release?: ClientRelease;
    /** Her acceptance campaign (KO-1012). */
    trials?: ClientTrials;
  },
): ShellClientDesktop {
  const { stage, contact, agency, waiting } = facts;
  const release = facts.release ?? null;
  const published = facts.ideaPublishedAt
    ? format.date(facts.ideaPublishedAt, { day: "numeric", month: "short" })
    : null;
  // Her site stays live while the next version is prepared (its figures come with Delivery, sprint 11).
  const live = stage === "delivery" || release?.live === true;
  const trials = stage === "acceptance" ? (facts.trials ?? null) : null;
  return {
    greeting: m["web.clientDesktop.greeting"]({ firstName: facts.firstName }),
    lead: leadOf(m, stage, {
      contact,
      agency,
      project: facts.project,
      waiting: waiting.some((item) => item.app === "idea"),
      release,
      trials,
    }),
    label: m["web.clientDesktop.label"](),
    ...(contact
      ? { contact: { name: contact, detail: m["web.clientDesktop.contact"]({ agency }) } }
      : {}),
    journey: journeyOf(m, stage, { contact, publishedOn: published, release, trials }),
    waiting: {
      title: m["web.clientDesktop.waiting.title"](),
      items: waiting,
      emptyTitle: m["web.clientDesktop.waiting.empty"](),
      emptyText: emptyTextOf(m, stage, release),
    },
    // While she plays, the card says how far her trials are and what the test version holds (KO-1012).
    aside: trials
      ? {
          icon: "science",
          kicker: m["web.clientDesktop.trialsCard.kicker"](),
          figure: m["web.clientDesktop.trialsCard.figure"]({
            played: trials.played,
            total: trials.total,
          }),
          title: m["web.clientDesktop.trialsCard.title"](),
          text: trials.note,
        }
      : {
          icon: "language",
          kicker: m["web.clientDesktop.site.kicker"](),
          title: live ? m["web.clientDesktop.site.live"]() : m["web.clientDesktop.site.notLive"](),
          text: live
            ? m["web.clientDesktop.site.liveText"]()
            : m["web.clientDesktop.site.notLiveText"](),
        },
  };
}

/**
 * The line under each tile that the host knows: where the project stands, on the "Votre projet" tile; while she plays
 * (KO-1012), her trials on "Vos essais", the building finished on "Avancement" and "Après vos essais" on "Votre site".
 */
export function clientAppStatus(
  m: WebMessages,
  stage: ProjectStage,
  reading: boolean,
  release?: ClientRelease,
  trials?: ClientTrials,
): Record<string, ShellAppStatus> {
  const project = {
    idea: { line: projectLineOf(m, stage, reading, release ?? null), current: true },
  };
  if (stage !== "acceptance" || !trials) return project;
  return {
    ...project,
    tickets: { line: m["web.clientDesktop.line.builtDone"]() },
    acceptance: {
      line: m["web.clientDesktop.line.trials"]({ played: trials.played, total: trials.total }),
    },
    "client-site": { line: m["web.clientDesktop.line.afterTrials"]() },
  };
}

/**
 * The badge after the project's name (KO-506, KO-608): the version handed to her to validate, the version prepared
 * after one she signed ("v0.2.0 · en préparation"), "bientôt en ligne" once she signed the acceptance report (KO-1012),
 * else the stage in her words.
 */
export function clientBadgeOf(
  m: WebMessages,
  stage: ProjectStage,
  facts: { version: string | null; release?: ClientRelease; accepted?: boolean },
): string {
  // She signed the acceptance report: her site goes live soon (KO-1012).
  if (stage === "acceptance" && facts.accepted) return m["web.clientDesktop.badge.accepted"]();
  if (stage === "validation" && facts.version) {
    return m["web.clientDesktop.badge.validationVersion"]({ version: facts.version });
  }
  if (stage === "framing" && facts.release) {
    return m["web.clientDesktop.badge.next"]({ version: facts.release.version });
  }
  return m[`web.clientDesktop.badge.${stage}`]();
}

/** The shared words of the screens before her desktop is there: opening, a failure, nothing shared yet. */
function ClientStatus({
  me,
  kind,
  agency,
  onRetry,
  onSignOut,
}: {
  me: Me;
  kind: "loading" | "failed" | "empty";
  agency?: string;
  /** Reads her desktop again; offered when it failed. */
  onRetry?: () => void;
  onSignOut?: () => void;
}) {
  const m = useMessages();
  return (
    <SignInFrame person={personOf(me.user)} footer="legal">
      <section className="signin-card" aria-live="polite">
        <p role={kind === "failed" ? "alert" : "status"} className="signin-intro">
          {kind === "loading"
            ? m["web.clientDesktop.loading"]()
            : kind === "failed"
              ? m["web.clientDesktop.failed"]()
              : m["web.clientDesktop.empty"]({ agency: agency ?? "" })}
        </p>
        {kind === "failed" ? (
          <>
            <button
              type="button"
              className="signin-primary signin-primary--compact signin-actions--spaced"
              onClick={onRetry}
            >
              {m["web.clientDesktop.retry"]()}
            </button>
            <button type="button" className="signin-quiet signin-quiet--strong" onClick={onSignOut}>
              {m["web.clientDesktop.signOut"]()}
            </button>
          </>
        ) : null}
      </section>
    </SignInFrame>
  );
}

/** What Koklo's small window learns from the apps of her space, never from a module's name: their pages and their message. */
export interface KokloAppsView {
  /** The message key of each page's name, from the sidebars of the apps' client views. */
  readonly pageKeys: Readonly<Record<string, string>>;
  /** The operations Koklo prepares as a message to the team (`apps[].client.koklo.message`). */
  readonly messageOperations: ReadonlySet<string>;
}

/** The apps of the modules enabled in her space, read through what they declare (`apps[].client`). */
export function kokloAppsOf(
  workspace: readonly AnyModule[],
  enabled: readonly string[],
): KokloAppsView {
  const views = workspace
    .filter((module) => enabled.includes(module.id))
    .flatMap((module) => (module.apps ?? []).flatMap((app) => (app.client ? [app.client] : [])));
  return {
    pageKeys: Object.fromEntries(
      views.flatMap((view) => view.sidebar.map((item) => [item.id, item.label] as const)),
    ),
    messageOperations: new Set(views.flatMap((view) => view.koklo?.message ?? [])),
  };
}

/** The name of a page in her language; a page this desktop does not know shows its id. */
export const pageLabelOf =
  (translate: (key: string) => string, pageKeys: Readonly<Record<string, string>>) =>
  (page: string): string => {
    const key = pageKeys[page];
    return key ? translate(key) : page;
  };

/**
 * A client's desktop (KO-306): the shell fed with her Client space's apps, the project shared with her and where it
 * stands, and nothing of the agency's. Which apps, which project and which contact all come from `desktop.get`, which
 * the server answers from her own permissions. When it says she is not on the client side, her desktop is the agency's:
 * `team` is shown instead.
 */
export function ClientDesktop({ me, team }: { me: Me; team: ReactNode }) {
  const locale = useLocale();
  const m = useMessages();
  const format = useFormat();
  const workspace = useWorkspaceModules();
  const translate = useTranslate(workspace.catalogs);
  const search = useSearch({ from: "/" });
  const navigate = useNavigate({ from: "/" });
  const desk = useQuery(orpc.desktop.get.queryOptions());
  const projects = useQuery(orpc.projects.list.queryOptions());
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const agency = desk.data?.agency ?? organization?.name ?? "";
  const shared = useMemo(() => desk.data?.projects ?? [], [desk.data]);
  const current: DesktopProject | undefined =
    shared.find((item) => item.id === search.p) ?? shared[0];
  // The apps and the name are those of the space the project is shared with, not of her other spaces.
  const space = desk.data?.spaces.find((item) => item.id === current?.spaceId);
  const projectId = current?.id;
  const project = projects.data?.find((item) => item.id === projectId);
  const stage: ProjectStage = current?.stage ?? "idea";
  // Her groups (`clientGroup`) stay once a version was handed to her, whatever the current version is.
  const groupStage = clientGroupStage(stage, current?.versionHanded ?? false);
  const notifications = useNotifications(workspace.catalogs);
  const dependents = useMemo(() => dependentsOf(workspace.modules), [workspace.modules]);
  useProjectEvents(projectId, notifications.arrive, undefined, dependents);
  const connection = useConnection();
  const switchOrganization = useSwitchOrganization();
  const account = useAccount(me, {
    switchOrganization: (id) => void switchOrganization(id),
    agentsApp: "",
    kind: "client",
  });
  const role = organization?.role;
  const can = useMemo(() => clientCanOf(role), [role]);
  const [appearance, setAppearance] = usePersonSetting(appearanceKey(me.user.id), parseAppearance);
  const moduleSearch = useModuleSearch(projectId, workspace.catalogs);
  const modules = useMemo(
    () => [
      ...clientDesktopModules(workspace.modules, space?.modules ?? [], groupStage),
      clientSettingsModule,
    ],
    [workspace.modules, space?.modules, groupStage],
  );
  const reached = useMemo(() => reachedJourneyEvents(stage), [stage]);
  const ideaBar = useIdeaBar(projectId, modules, false);
  const sources = useMemo(
    () => attentionSourcesOf(workspace.modules, space?.modules ?? [], groupStage),
    [workspace.modules, space?.modules, groupStage],
  );
  const kokloApps = useMemo(
    () => kokloAppsOf(workspace.modules, space?.modules ?? []),
    [workspace.modules, space?.modules],
  );
  const waiting = useWaitingItems(projectId, sources, can, locale);
  // Her campaign while she plays (KO-1012): a shared read, read again when `acceptance.changed` arrives.
  const trying = stage === "acceptance" && (space?.modules ?? []).includes("acceptance");
  const campaignRead = useQuery({
    ...sharedQuery<{ campaign: ClientTrials }>("acceptance.clientWindow", { projectId }),
    enabled: trying && projectId !== undefined,
  });
  const trials = trying ? (campaignRead.data?.campaign ?? null) : null;
  const roleLabel = m[ROLE_LABELS[role ?? "client"]]();
  const readingIdea = waiting.some((item) => item.app === "idea");
  const contact = current?.contact?.name ?? null;
  const firstContact = contact ? firstOf(contact) : null;
  const clientDesktop = useMemo<ShellClientDesktop | undefined>(() => {
    if (!current || !project) return undefined;
    return clientDesktopOf(m, format, {
      firstName: firstNameOf(me.user.name, me.user.email),
      stage,
      contact,
      agency,
      project: project.name,
      ideaPublishedAt: current.ideaPublishedAt,
      waiting,
      release: current.release ?? null,
      trials,
    });
  }, [current, project, stage, contact, agency, waiting, me.user, format, m, trials]);
  const release = current?.release ?? null;
  const appStatus = useMemo(
    () => clientAppStatus(m, stage, readingIdea, release, trials),
    [m, stage, readingIdea, release, trials],
  );
  const breadcrumb = useMemo<Crumb[]>(() => {
    if (!project) return [];
    return [
      {
        id: "project",
        strong: true,
        label: project.name,
        // The version handed to her, or the one prepared after one she signed: the numbers she is told (KO-506,
        // KO-608, boards FinMarieValider, FinMarieCeQuiChange).
        badge: clientBadgeOf(m, stage, {
          version: project.version,
          release,
          accepted: current?.accepted === true,
        }),
        ...(stage === "validation" ? { badgeTone: "waiting" as const } : {}),
        ariaLabel: m["web.clientDesktop.projectsMenu"]({ name: project.name }),
        ...(shared.length > 1
          ? {
              options: shared.flatMap((item) => {
                const label = projects.data?.find((entry) => entry.id === item.id)?.name;
                return label
                  ? [
                      {
                        id: item.id,
                        label,
                        selected: item.id === project.id,
                        onSelect: () => void navigate({ search: { p: item.id } }),
                      },
                    ]
                  : [];
              }),
            }
          : {}),
      },
    ];
  }, [project, shared, projects.data, stage, m, navigate, release, current]);
  const proposalLabels = useProposalLabels();
  const proposalErrorText = useProposalErrorText();
  const host = useMemo(
    () => ({
      projectId,
      call: callOperation,
      can,
      errorOf: operationErrorOf,
      proposalLabels,
      proposalErrorText,
      leftOrganization: () => undefined,
    }),
    [projectId, can, proposalLabels, proposalErrorText],
  );
  const context: DesktopContextValue = {
    projectId,
    me,
    canManage: false,
    openProject: (id) => navigate({ search: { p: id } }),
  };
  const setWindows = (next: WindowsParams) =>
    navigate({ search: (prev) => ({ ...prev, w: next.w, f: next.f, at: next.at }) });
  const dropPage = useCallback(
    () => void navigate({ search: (prev) => ({ ...prev, at: undefined }), replace: true }),
    [navigate],
  );
  // The agency's desktop, handed over to below, does it itself.
  useDropStrayPage(
    search,
    modules,
    workspace.settled && desk.data !== undefined && desk.data.kind !== "team",
    dropPage,
  );
  const openIdea = () => setWindows({ w: "idea", f: "idea" });
  if (desk.isError || projects.isError) {
    return (
      <ClientStatus
        me={me}
        kind="failed"
        onRetry={() => void Promise.all([desk.refetch(), projects.refetch()])}
        onSignOut={account.onSignOut}
      />
    );
  }
  if (!desk.data || !projects.data) return <ClientStatus me={me} kind="loading" />;
  if (desk.data.kind === "team") return team;
  if (!clientDesktop) return <ClientStatus me={me} kind="empty" agency={agency} />;
  return (
    <DesktopContext.Provider value={context}>
      <Shell
        locale={locale}
        modules={modules}
        host={host}
        translate={translate}
        can={can}
        happened={(event) => reached.has(event)}
        windows={{ w: search.w, f: search.f, at: search.at }}
        onWindowsChange={setWindows}
        personId={me.user.id}
        settingsApp="settings"
        breadcrumb={breadcrumb}
        notifications={notifications}
        account={{
          ...account,
          detail: space?.name
            ? m["web.account.detail"]({ role: roleLabel, organization: space.name })
            : roleLabel,
        }}
        search={moduleSearch}
        appStatus={appStatus}
        {...(ideaBar ? { appInfo: ideaBar } : {})}
        searchScope={project?.name}
        theme={appearance}
        onThemeChange={setAppearance}
        connection={connection}
        clientDesktop={clientDesktop}
        koklo={
          organization?.hasAiKey === false ? (
            <ClientKokloUnavailable onOpenIdea={openIdea} />
          ) : (
            (panel) =>
              panel.projectId ? (
                <KokloChat
                  panel={panel}
                  projectId={panel.projectId}
                  version={undefined}
                  client={{
                    contact: firstContact,
                    pageLabel: pageLabelOf(translate, kokloApps.pageKeys),
                    messageOperations: kokloApps.messageOperations,
                    openIdea,
                  }}
                />
              ) : (
                <p role="status">{m["web.koklo.client.noProject"]()}</p>
              )
          )
        }
      />
    </DesktopContext.Provider>
  );
}
