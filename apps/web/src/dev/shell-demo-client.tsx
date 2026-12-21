import type { ProjectStage } from "@koklo/contract";
import { createTranslator, kitMessages, reachedJourneyEvents } from "@koklo/kit";
import { type Crumb, Shell, type ShellWaitingItem, type WindowsParams } from "@koklo/shell";
import { useFormat } from "@koklo/ui";
import { useEffect, useMemo, useState } from "react";
import * as webMessages from "../generated/paraglide/messages/_index.js";
import { Thread } from "../koklo/thread.tsx";
import { useLocale, useMessages } from "../lib/i18n.tsx";
import { useProposalErrorText, useProposalLabels } from "../lib/proposal-labels.ts";
import {
  attentionSourcesOf,
  clientAppStatus,
  clientDesktopOf,
  kokloAppsOf,
  pageLabelOf,
} from "../os/client-desktop.tsx";
import { clientDesktopModules } from "../os/client-modules.ts";
import { DesktopContext } from "../os/desktop-context.tsx";
import { clientSettingsModule } from "../os/web-modules.ts";
import { useWorkspaceModules } from "../os/workspace-modules.ts";
import { demoIdeaComments, demoIdeaHost } from "./shell-demo-idea.ts";
import { DEMO_PROJECT_ID } from "./shell-demo-projects.ts";
import { useDemoLayers } from "./shell-page-layers.ts";

/** The stages the boards of Marie's desktop name, in the order of the project's: `?stage=idee` is FinMarieIdeeBureau. */
const STAGES: Readonly<Record<string, ProjectStage>> = {
  idee: "idea",
  cadrage: "framing",
  validation: "validation",
  construction: "construction",
  recette: "acceptance",
  enligne: "delivery",
};

/**
 * What Marie asked Koklo and what it answered, on the two boards that show her Koklo: `?koklo=idea` explains a word on the
 * idea page (FinMarieIdeeKoklo); `?koklo=progress` explains a step of the building (FinMarieKokloPetite).
 */
function demoKokloMessages(m: ReturnType<typeof useMessages>, which: "idea" | "progress") {
  const text = (id: string, role: "user" | "assistant", value: string) => ({
    id,
    role,
    parts: [{ type: "text" as const, text: value }],
  });
  return which === "progress"
    ? [
        text("q", "user", m["web.devShell.koklo.progress.question"]()),
        text("a", "assistant", m["web.devShell.koklo.progress.answer"]()),
      ]
    : [
        text("q", "user", m["web.devShell.koklo.idea.question"]()),
        text("a", "assistant", m["web.devShell.koklo.idea.answer"]()),
      ];
}

const query = () => new URLSearchParams(window.location.search);

/**
 * /dev/shell?who=marie, development only: the client's desktop fed with demo facts, to compare with the boards
 * FinMarieIdeeBureau (`?stage=idee`, the default) and the stages after it (FinMarieValidation, FinMarieConstruction,
 * FinMarieEssais, FinMarieEnLigne). Windows stay in this page's memory, not in the URL.
 */
export function ClientShellDemo() {
  const locale = useLocale();
  const m = useMessages();
  const format = useFormat();
  const workspace = useWorkspaceModules();
  const translate = useMemo(
    () => createTranslator([kitMessages, webMessages, ...workspace.catalogs]).forLocale(locale),
    [locale, workspace.catalogs],
  );
  const stage = STAGES[query().get("stage") ?? "idee"] ?? "idea";
  // What waits for her comes from the apps' own words, as on her real desktop: Awa answered Marie's comment on the
  // second page. The demo hands the module's function the comments a real read would give.
  const [waiting, setWaiting] = useState<readonly ShellWaitingItem[]>([]);
  useEffect(() => {
    const sources = stage === "idea" ? attentionSourcesOf(workspace.modules, ["idea"]) : [];
    let live = true;
    Promise.all(
      sources.map(async ({ appId, attention }) =>
        (await attention.load())
          .default({ comments: demoIdeaComments(true) }, locale)
          .map((item) => ({ ...item, app: appId })),
      ),
    ).then((lists) => live && setWaiting(lists.flat()));
    return () => {
      live = false;
    };
  }, [workspace.modules, stage, locale]);
  const proposalLabels = useProposalLabels();
  const proposalErrorText = useProposalErrorText();
  const host = useMemo(
    () => demoIdeaHost({ proposalLabels, proposalErrorText }, "client"),
    [proposalLabels, proposalErrorText],
  );
  const modules = useMemo(
    () => [...clientDesktopModules(workspace.modules, ["idea"]), clientSettingsModule],
    [workspace.modules],
  );
  const kokloApps = useMemo(() => kokloAppsOf(workspace.modules, ["idea"]), [workspace.modules]);
  // `?open=idea` starts with "Votre projet" open (FinMarieIdee).
  const [windows, setWindows] = useState<WindowsParams>(() =>
    query().get("open") === "idea" ? { w: "idea", f: "idea" } : {},
  );
  const layers = useDemoLayers(m, translate, query().get("theme") === "dark" ? "dark" : "light");
  const reached = useMemo(() => reachedJourneyEvents(stage), [stage]);
  const kokloMessages = useMemo(
    () => demoKokloMessages(m, query().get("koklo") === "progress" ? "progress" : "idea"),
    [m],
  );
  const clientDesktop = clientDesktopOf(m, format, {
    firstName: "Marie",
    stage,
    contact: "Awa Diallo",
    agency: "Atelier Lumière",
    project: m["web.devShell.crumb.project"](),
    ideaPublishedAt: stage === "idea" ? null : "2027-02-02T10:00:00Z",
    waiting,
  });
  const breadcrumb: Crumb[] = [
    {
      id: "project",
      strong: true,
      label: m["web.devShell.crumb.project"](),
      badge: m[`web.clientDesktop.badge.${stage}`](),
    },
  ];
  const desktop = useMemo(
    () => ({
      projectId: DEMO_PROJECT_ID,
      me: {
        user: {
          id: "dev-shell",
          name: "Marie Lefèvre",
          email: "marie@salon-lumiere.fr",
          image: null,
        },
        organizations: [],
        activeOrganizationId: null,
        preferences: { locale: null, timeZone: null, timeZoneAutomatic: true, formatRegion: null },
      },
      canManage: false,
      openProject: () => undefined,
    }),
    [],
  );
  return (
    <DesktopContext.Provider value={desktop}>
      <Shell
        locale={locale}
        modules={modules}
        host={host}
        translate={translate}
        can={(permission) => /\.(read|comment|validate)$/.test(permission)}
        happened={(event) => reached.has(event)}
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
        searchScope={m["web.devShell.crumb.project"]()}
        appStatus={clientAppStatus(m, stage, waiting.length > 0)}
        clientDesktop={clientDesktop}
        koklo={(panel) => (
          <div
            className="ko-koklo-chat"
            data-koklo-chat
            data-expanded={panel.expanded || undefined}
          >
            <Thread
              projectId={DEMO_PROJECT_ID}
              conversationId="demo"
              initialMessages={kokloMessages}
              context={() => undefined}
              expanded={panel.expanded}
              hasPage={false}
              focusRequest={0}
              onStarted={() => undefined}
              onFinished={() => undefined}
              client={{
                contact: "Awa",
                pageLabel: pageLabelOf((key) => translate(key), kokloApps.pageKeys),
                messageOperations: kokloApps.messageOperations,
                openIdea: () => setWindows({ w: "idea", f: "idea" }),
              }}
            />
          </div>
        )}
      />
    </DesktopContext.Provider>
  );
}
