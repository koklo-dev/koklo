import type { Me } from "@koklo/contract";
import type { AnyModule } from "@koklo/kit";
import { createTranslator, kitMessages } from "@koklo/kit";
import { type Crumb, Shell, type WindowsParams } from "@koklo/shell";
import { useEffect, useMemo, useState } from "react";
import * as webMessages from "../generated/paraglide/messages/_index.js";
import { useLocale, useMessages } from "../lib/i18n.tsx";
import { useProposalErrorText, useProposalLabels } from "../lib/proposal-labels.ts";
import { acceptanceLines } from "../os/acceptance-tile.ts";
import { DesktopContext } from "../os/desktop-context.tsx";
import { framingLine } from "../os/framing-tile.ts";
import { OrgDataProvider } from "../os/org/org-data.tsx";
import { projectBadge, projectBadgeTone } from "../os/project-stage.ts";
import { stateWordOf, VERSIONS, versionMenuOf, versionsTileOf } from "../os/version-menu.ts";
import { projectInfoModule } from "../os/web-modules.ts";
import {
  loadWorkspaceModules,
  NO_WORKSPACE_MODULES,
  useWorkspaceModules,
} from "../os/workspace-modules.ts";
import { NewProjectDialog } from "../projects/new-project-dialog.tsx";
import { ProjectServicesProvider } from "../projects/services.ts";
import {
  demoHappened,
  demoModules,
  demoOrganizationHappened,
  demoOrganizationModules,
  deskWidgets,
} from "./shell-demo.ts";
import {
  acceptanceDemoAt,
  acceptanceDemoOf,
  demoOverviewOf,
  withDemoAcceptance,
} from "./shell-demo-acceptance.ts";
import { agentsDemoAt, agentsDemoOf, withDemoAgents } from "./shell-demo-agents.ts";
import { ClientShellDemo } from "./shell-demo-client.tsx";
import {
  DELIVERABLE_MODULES,
  useDeliverablesDemo,
  withDemoDeliverables,
} from "./shell-demo-deliverables.ts";
import { designDemoAt, designDemoOf, withDemoDesign } from "./shell-demo-design.ts";
import { demoOverview, withDemoFraming, writtenOf } from "./shell-demo-framing.ts";
import { withDemoFunctional } from "./shell-demo-functional.ts";
import {
  demoFunctionalKoklo,
  demoReviewKoklo,
  demoSpecOf,
} from "./shell-demo-functional-koklo.tsx";
import { demoIdeaHost } from "./shell-demo-idea.ts";
import { mockupsDemoAt, mockupsDemoOf, withDemoMockups } from "./shell-demo-mockups.ts";
import { demoOrgProjects, useDemoOrgData } from "./shell-demo-org.ts";
import { DEMO_PROJECT_ID, demoProjectServices } from "./shell-demo-projects.ts";
import { withDemoReview } from "./shell-demo-review.ts";
import { demoTeamHost, teamDemoOf } from "./shell-demo-team.ts";
import { ticketsDemoAt, ticketsDemoOf, withDemoTickets } from "./shell-demo-tickets.ts";
import { deskVersionsOf, versionsDemoOf, withDemoVersions } from "./shell-demo-versions.ts";
import { useDemoLayers } from "./shell-page-layers.ts";
import "./shell-page.css";

const DEMO_ME: Me = {
  user: { id: "dev-shell", name: "Awa Diallo", email: "awa@atelier-lumiere.fr", image: null },
  organizations: [],
  activeOrganizationId: null,
  preferences: { locale: null, timeZone: null, timeZoneAutomatic: true, formatRegion: null },
};

const query = () => new URLSearchParams(window.location.search);
const theme = () => (query().get("theme") === "dark" ? "dark" : "light");

/** A stand-in whose apps have no place on the desktop or in the dock while the real module loads. */
const hiddenApps = (module: AnyModule): AnyModule => ({
  ...module,
  apps: module.apps?.map((app) => ({ ...app, desktop: { page: "hidden" as const } })),
});

/**
 * /dev/shell, development only: the desktop fed by demo modules, to compare with the boards FinBureau*, FinBarres and
 * FinPleinEcran* (add `?theme=dark` for FinBureauSombre, `?stage=idee` for a project whose idea is not published yet,
 * FinIdeeAppAVenir; `?view=org` shows the organization's desktop, boards FinOrg*, and `&day=first` its first day). Windows stay in this page's memory, not in the URL.
 */
export function ShellPage() {
  return query().get("who") === "marie" ? <ClientShellDemo /> : <TeamShellPage />;
}

/**
 * The real Framing, Functional and Review modules (KO-402, KO-403, KO-501), in place of the demo's stand-ins once the
 * idea is published: they are preview modules, which the desktop's loader leaves out without an API to list them.
 */
function useFramingDemo() {
  const [found, setFound] = useState(NO_WORKSPACE_MODULES);
  useEffect(() => {
    if (query().get("stage") === "idee") return;
    void loadWorkspaceModules().then(setFound);
  }, []);
  return useMemo(
    () => ({
      module: found.modules.find((module) => module.id === "framing"),
      functional: found.modules.find((module) => module.id === "functional"),
      review: found.modules.find((module) => module.id === "review"),
      versions: found.modules.find((module) => module.id === "versions"),
      design: found.modules.find((module) => module.id === "design"),
      mockups: found.modules.find((module) => module.id === "mockups"),
      tickets: found.modules.find((module) => module.id === "tickets"),
      acceptance: found.modules.find((module) => module.id === "acceptance"),
      agents: found.modules.find((module) => module.id === "agents"),
      // The engine's deliverables (KO-1312): Data, Technical and Architecture, for `?deliverables=`.
      deliverables: found.modules.filter((module) => DELIVERABLE_MODULES.includes(module.id)),
      all: found.modules,
      catalogs: found.catalogs,
    }),
    [found],
  );
}

function TeamShellPage() {
  const locale = useLocale();
  const m = useMessages();
  const workspace = useWorkspaceModules();
  const framing = useFramingDemo();
  const translate = useMemo(
    () =>
      createTranslator([
        kitMessages,
        webMessages,
        ...workspace.catalogs,
        ...framing.catalogs,
      ]).forLocale(locale),
    [locale, workspace.catalogs, framing.catalogs],
  );
  // `?open=project-info` starts with Project info open, `?view=org&open=team&team=solo|sent` with the Team app and its
  // state (FinEquipe*), `?open=review` with the Review (`&review=mid`, FinRelectureAccueilMilieu); `?np=` opens the new
  // project window (KO-106).
  const [windows, setWindows] = useState<WindowsParams>(() => {
    const open = query().get("open");
    return open &&
      [
        "project-info",
        "team",
        "idea",
        "functional",
        "framing.architecture",
        "review",
        "versions",
        "design",
        "mockups",
        "tickets",
        "acceptance",
        "agents",
        ...DELIVERABLE_MODULES,
      ].includes(open)
      ? {
          w: open,
          f: open,
          // `&design=proposed` opens the Design on the system Koklo proposed (FinDesignProposition, KO-702).
          ...(open === "design" ? { at: designDemoAt(designDemoOf(query().get("design"))) } : {}),
          // `&mockups=drawn` opens the Mockups app on S-05, drawn on the phone and the desktop (FinMaquettes, KO-802).
          ...(open === "mockups"
            ? { at: mockupsDemoAt(mockupsDemoOf(query().get("mockups"))) }
            : {}),
          // `&tickets=sprint` opens the Tickets app on sprint 2's board (FinTicketsSprint, KO-904).
          ...(open === "tickets" && ticketsDemoAt(ticketsDemoOf(query().get("tickets")))
            ? { at: ticketsDemoAt(ticketsDemoOf(query().get("tickets"))) ?? "/" }
            : {}),
          // `&acceptance=group|feature` opens Acceptance on Rappels or F-016 (FinRecetteParcours, FinRecetteScenarios).
          ...(open === "acceptance" && acceptanceDemoAt(acceptanceDemoOf(query().get("acceptance")))
            ? { at: acceptanceDemoAt(acceptanceDemoOf(query().get("acceptance"))) ?? "/" }
            : {}),
          // `&agents=fiche` opens the Agents app on Moussa's agent's sheet (FinAgentsFiche, KO-909).
          ...(open === "agents" && agentsDemoAt(agentsDemoOf(query().get("agents")))
            ? { at: agentsDemoAt(agentsDemoOf(query().get("agents"))) ?? "/" }
            : {}),
          // `&at=/tables/reservations/rendez_vous` opens a deliverable's window on that page (KO-1312).
          ...(DELIVERABLE_MODULES.includes(open) && query().get("at")
            ? { at: query().get("at") ?? "/" }
            : {}),
        }
      : {};
  });
  const proposalLabels = useProposalLabels();
  const proposalErrorText = useProposalErrorText();
  // `?open=idea` opens the real Idea window on the team's side, with Marie's comment to answer (FinIdeeCommentaire, KO-307).
  const ideaOpen = query().get("open") === "idea";
  // `?open=design` opens the Design module on board FinDesign, `&design=empty` before anything is proposed (KO-701).
  const designDemo = designDemoOf(query().get("design"));
  // `?open=mockups` opens the Mockups app on board FinMaquettesADessiner, `&mockups=nolist` before the list (KO-801),
  // `&mockups=drawn` on S-05 drawn (FinMaquettes, KO-802).
  const mockupsDemo = mockupsDemoOf(query().get("mockups"));
  // `?open=tickets` opens the Tickets app on board FinTicketsDecoupage, `&tickets=sprints` on FinTickets (KO-901),
  // `&tickets=sprint` on sprint 2 (FinTicketsSprint, KO-904).
  const ticketsOpen = query().get("open") === "tickets";
  const ticketsDemo = ticketsDemoOf(query().get("tickets"));
  // `?open=agents` opens the Agents app on board FinAgents, `&agents=lea|fiche|pause|sombre` on its other boards (KO-909).
  const agentsOpen = query().get("open") === "agents";
  // `?open=acceptance` opens the Acceptance app on `Campagne proposée`, `&acceptance=open` on campaign R-1 (KO-1001),
  // `&acceptance=ready|group|feature` on its other boards (KO-1004).
  const acceptanceOpen = query().get("open") === "acceptance";
  const acceptanceDemo = acceptanceDemoOf(query().get("acceptance"));
  // The Recette and Tickets tiles' lines of `?versions=recette` (KO-1012), from the demo's `acceptance.overview`.
  const acceptanceTiles = useMemo(() => demoOverviewOf(acceptanceDemo), [acceptanceDemo]);
  const agentsDemo = agentsOpen ? agentsDemoOf(query().get("agents")) : null;
  // `?versions=ready|sent|noclient|all|signed` puts the Versions module (KO-506, KO-601, KO-605) in place of the stand-in.
  const versionsDemo = versionsDemoOf(query().get("versions"));
  // `?versions=desk` (KO-603): the version the desktop follows, v0.1.0 unless `&follow=` says another; the same for
  // `?versions=changes` (KO-607), where the desktop follows v0.2.0 with `&follow=0.2.0`.
  // `?versions=recette&acceptance=open` (KO-1012, board FinBureauRecette): the same desktop, v0.1.0 in acceptance.
  const recette = versionsDemo === "recette";
  const desk = versionsDemo === "desk" || versionsDemo === "changes" || recette;
  const [followed, setFollowed] = useState(() => query().get("follow") ?? "0.1.0");
  // `?deliverables=fige` (KO-1312): the Data, the Technical and the Architecture frozen for v0.1.0, being built.
  const deliverablesOn = query().get("deliverables") === "fige";
  const deliverables = useDeliverablesDemo(deliverablesOn, framing.all, framing.catalogs, "team");
  const host = useMemo(
    () =>
      withDemoAcceptance(
        withDemoAgents(
          withDemoTickets(
            withDemoDeliverables(
              withDemoMockups(
                withDemoDesign(
                  withDemoVersions(
                    withDemoReview(
                      withDemoFunctional(
                        withDemoFraming(
                          ideaOpen
                            ? demoIdeaHost({ proposalLabels, proposalErrorText }, "team")
                            : demoTeamHost(teamDemoOf(query().get("team")), {
                                proposalLabels,
                                proposalErrorText,
                              }),
                          query().get("framing") === "end",
                          query().get("spec") === "frozen",
                          writtenOf(query().get("spec")),
                        ),
                        demoSpecOf(query().get("spec")),
                        query().get("open") === "functional",
                      ),
                      query().get("review") === "mid",
                    ),
                    versionsDemo,
                    { followed, onFollow: setFollowed },
                  ),
                  designDemo,
                ),
                mockupsDemo,
              ),
              deliverables,
            ),
            ticketsDemo,
          ),
          agentsDemo,
        ),
        acceptanceDemo,
      ),
    [
      ideaOpen,
      proposalLabels,
      proposalErrorText,
      versionsDemo,
      followed,
      designDemo,
      mockupsDemo,
      deliverables,
      ticketsDemo,
      agentsDemo,
      acceptanceDemo,
    ],
  );
  const np = query().get("np");
  const [target, setTarget] = useState<string | undefined>(
    np === "form" ? "new" : np ? DEMO_PROJECT_ID : undefined,
  );
  const services = useMemo(
    () =>
      demoProjectServices({
        phase: np === "ready" ? "ready" : np === "failed" ? "failed" : "making",
        client:
          query().get("people") === "joined"
            ? ("joined" as const)
            : query().get("people") === "sent"
              ? ("invited" as const)
              : ("none" as const),
        failing: query().get("fail")?.split(",").includes("retry") ?? false,
      }),
    [np],
  );
  const desktop = useMemo(
    () => ({
      projectId: DEMO_PROJECT_ID,
      me: DEMO_ME,
      canManage: true,
      openProject: () => undefined,
    }),
    [],
  );
  // The agency's four and the client the project names, as Project info counts them.
  const peopleCount =
    4 + (query().get("people") === "joined" || query().get("people") === "sent" ? 1 : 0);
  const org = query().get("view") === "org";
  const framingOver = query().get("framing") === "end";
  const teamState = teamDemoOf(query().get("team"));
  // The Team's sidebar counts the people and the invitations waiting (FinEquipeMembres, FinEquipeSombre).
  const teamCounts = {
    members: teamState === "solo" ? 1 : teamState === "sent" ? 2 : 4,
    ...(teamState === "sent" ? { invitations: 2 } : {}),
  };
  const first = query().get("day") === "first";
  const happened = useMemo(() => {
    if (org) return demoOrganizationHappened;
    const base = demoHappened(query().get("stage"));
    // The desktop of `?versions=desk`: v0.1.0 was signed, its tickets are being built.
    // At the acceptance (`?versions=recette`), its tickets are built too.
    if (recette) {
      return (event: string) =>
        event === "versions.signed" || event === "tickets.versionBuilt" || base(event);
    }
    return desk ? (event: string) => event === "versions.signed" || base(event) : base;
  }, [org, desk, recette]);
  const layers = useDemoLayers(m, translate, theme(), org);
  const failing = useMemo(() => new Set((query().get("fail") ?? "").split(",")), []);
  const lea = query().get("who") === "lea";
  const orgData = useDemoOrgData(m, first, failing, lea);
  const projects = useMemo(() => demoOrgProjects(m, first), [m, first]);
  const modules = useMemo(
    () =>
      org
        ? demoOrganizationModules(first, workspace.modules, lea)
        : [
            ...demoModules.map((demo) => {
              // The framing module's "To decide" takes the demo's place once its framing is over (FinCadrageBureau).
              if (demo.id === "framing") {
                if (!framing.module) return demo;
                return framingOver || desk ? framing.module : { ...framing.module, widgets: [] };
              }
              // The project card follows the version picked; the other cards are the demo's (KO-603).
              if (desk && demo.id === "versions" && framing.versions) {
                return {
                  ...framing.versions,
                  widgets: [...(framing.versions.widgets ?? []), ...deskWidgets],
                };
              }
              // The Review module (KO-501) takes the stand-in's place, its tile and window.
              if (demo.id === "review") return framing.review ?? demo;
              // So does the Mockups module (KO-801), with no tile: it opens from the Design sheet.
              if (demo.id === "mockups") return framing.mockups ?? demo;
              // The Tickets module (KO-901) takes the stand-in's place where its window, the Agents window (which reads
              // what each agent does, KO-909) or the signed version's card shows; elsewhere the desktop keeps the
              // stand-in's coming-up tile the boards draw.
              if (
                demo.id === "tickets" &&
                (ticketsOpen || agentsOpen || versionsDemo === "signed")
              ) {
                return framing.tickets ?? demo;
              }
              // The Agents module takes the stand-in's place while its window is open (KO-909); until it is loaded, the
              // stand-in is hidden, or the dock would show it for a moment beside the open window (KO-913: the flaky
              // dock of FinAgents and FinAgentsLea in CI, where that moment is long enough to be drawn).
              // The Acceptance module (KO-1001) takes the stand-in's place while its window is open.
              if ((acceptanceOpen || recette) && demo.id === "acceptance") {
                return framing.acceptance ?? demo;
              }
              if (agentsOpen && demo.id === "agents") return framing.agents ?? hiddenApps(demo);
              if (versionsDemo && demo.id === "versions") return framing.versions ?? demo;
              if (framingOver && demo.id === "versions") {
                return {
                  ...demo,
                  widgets: (demo.widgets ?? []).filter((widget) => widget.id !== "decide"),
                };
              }
              return ideaOpen && demo.id === "idea"
                ? (workspace.modules.find((found) => found.id === "idea") ?? demo)
                : demo;
            }),
            ...(framing.functional ? [framing.functional] : []),
            ...(framing.design ? [framing.design] : []),
            ...(deliverables ? framing.deliverables : []),
            projectInfoModule,
          ],
    [
      org,
      first,
      lea,
      workspace.modules,
      ideaOpen,
      framing.module,
      framing.functional,
      framing.review,
      framing.versions,
      framing.design,
      framing.mockups,
      framing.tickets,
      framing.agents,
      framing.acceptance,
      framing.deliverables,
      deliverables,
      framingOver,
      versionsDemo,
      desk,
      ticketsOpen,
      agentsOpen,
      acceptanceOpen,
      recette,
    ],
  );
  // The project's name opens its info, on the overview, and the version badge follows it (KO-107).
  const openInfo = () => setWindows({ w: "project-info", f: "project-info" });
  const stage =
    query().get("stage") === "idee"
      ? ("idea" as const)
      : versionsDemo === "sent"
        ? ("validation" as const)
        : recette
          ? ("acceptance" as const)
          : acceptanceOpen &&
              [
                "open",
                "ready",
                "group",
                "feature",
                "trial",
                "returns",
                "classify",
                "notes",
                "report",
                "signed",
              ].includes(acceptanceDemo)
            ? ("acceptance" as const)
            : versionsDemo === "all" ||
                query().get("spec") === "versions" ||
                deliverablesOn ||
                ticketsOpen ||
                agentsOpen ||
                acceptanceOpen
              ? ("construction" as const)
              : ("framing" as const);
  const deskList = useMemo(
    () => (desk ? deskVersionsOf(followed, recette ? "recette" : "desk") : undefined),
    [desk, followed, recette],
  );
  const deskLine = deskList?.versions.find((line) => line.number === followed);
  const badge = deskLine
    ? m["web.project.line"]({ version: followed, stage: stateWordOf(translate, deskLine.state) })
    : versionsDemo === "signed"
      ? // Once Marie signed v0.1.0, the desktop follows the current version: v0.2.0, in framing (KO-605).
        projectBadge(m, { version: "0.2.0", stage: "framing" })
      : projectBadge(m, { version: "0.1.0", stage });
  const openVersions = (at: string) => setWindows({ w: VERSIONS, f: VERSIONS, at });
  const breadcrumb: Crumb[] = [
    { id: "organization", label: m["web.devShell.crumb.organization"]() },
    ...(org
      ? []
      : [
          {
            id: "project",
            label: m["web.devShell.crumb.project"](),
            ariaLabel: m["web.desktop.projectInfo"]({ name: m["web.devShell.crumb.project"]() }),
            onSelect: openInfo,
            strong: true,
            ...(badge ? { badge } : {}),
            ...(projectBadgeTone({ stage }) ? { badgeTone: projectBadgeTone({ stage }) } : {}),
            // The badge's menu chooses the version the desktop follows (KO-603).
            ...(deskList
              ? {
                  versions: versionMenuOf(translate, deskList, {
                    follow: setFollowed,
                    open: openVersions,
                  }),
                }
              : {}),
            // The arrow of the badge lists the projects, as the real top bar does.
            options: projects.items.map((item) => ({
              id: item.id,
              label: item.name,
              selected: item.id === "portail",
              onSelect: () => undefined,
            })),
          },
        ]),
  ];
  return (
    <OrgDataProvider value={orgData}>
      <DesktopContext.Provider value={desktop}>
        <ProjectServicesProvider value={services}>
          <Shell
            locale={locale}
            modules={modules}
            host={host}
            translate={translate}
            happened={happened}
            windows={windows}
            onWindowsChange={setWindows}
            personId="dev-shell"
            settingsApp="settings"
            breadcrumb={breadcrumb}
            theme={layers.theme}
            onThemeChange={layers.setTheme}
            notifications={layers.notifications}
            account={layers.account}
            search={layers.search}
            searchScope={m[
              org ? "web.devShell.crumb.organization" : "web.devShell.crumb.project"
            ]()}
            {...(org
              ? {
                  projects: lea
                    ? { items: projects.items, onOpen: projects.onOpen }
                    : { ...projects, onNew: () => setTarget("new") },
                }
              : {})}
            {...(org
              ? {}
              : {
                  appStatus: deskList
                    ? {
                        idea: { line: m["web.devShell.status.idea"]() },
                        framing: { line: framingLine(translate, demoOverview(true)) },
                        review: { line: m["web.devShell.status.reviewNone"]() },
                        [VERSIONS]: { ...versionsTileOf(translate, deskList), current: true },
                        tickets: { line: m["web.devShell.status.ticketsDone"](), current: true },
                        team: { line: m["web.devShell.status.team"]() },
                        // At the acceptance, the Recette and Tickets tiles as the desktop reads them (KO-1012).
                        ...(recette ? acceptanceLines(translate, acceptanceTiles) : {}),
                      }
                    : framingOver
                      ? {
                          ...layers.appStatus,
                          review: {
                            ...layers.appStatus?.review,
                            line: m["web.devShell.status.reviewNone"](),
                          },
                          framing: {
                            ...layers.appStatus?.framing,
                            line: framingLine(translate, demoOverview(true)),
                          },
                        }
                      : layers.appStatus,
                })}
            {...demoFunctionalKoklo(query().get("open"), query().get("spec"))}
            {...demoReviewKoklo(query().get("open"), query().get("koklo"))}
            appInfo={{
              [projectInfoModule.id]: {
                subtitle: m["web.apps.projectInfo.subtitle"](),
                counts: { people: peopleCount },
              },
              team: { counts: teamCounts },
            }}
            // Widget editing and the catalog come with their tickets; the demo offers them as the board does.
            desktopMenu={{ onEditWidgets: () => undefined, onAddApp: () => undefined }}
          >
            <NewProjectDialog
              target={target}
              organization={{
                name: m["web.devShell.crumb.organization"](),
                slug: "atelier-lumiere",
              }}
              onTarget={setTarget}
              onOpen={() => setTarget(undefined)}
            />
          </Shell>
        </ProjectServicesProvider>
      </DesktopContext.Provider>
    </OrgDataProvider>
  );
}
