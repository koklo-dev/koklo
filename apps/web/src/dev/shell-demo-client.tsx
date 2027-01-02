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
  type ClientTrials,
  clientAppStatus,
  clientBadgeOf,
  clientDesktopOf,
  kokloAppsOf,
  pageLabelOf,
} from "../os/client-desktop.tsx";
import { clientDesktopModules } from "../os/client-modules.ts";
import { DesktopContext } from "../os/desktop-context.tsx";
import { clientSettingsModule } from "../os/web-modules.ts";
import {
  loadWorkspaceModules,
  NO_WORKSPACE_MODULES,
  useWorkspaceModules,
} from "../os/workspace-modules.ts";
import { clientDesignDemoOf, withDemoClientDesign } from "./shell-demo-client-design.ts";
import { withDemoProgress } from "./shell-demo-client-progress.ts";
import { withDemoClientSpec } from "./shell-demo-client-spec.ts";
import { trialsDemoOf, withDemoTrials } from "./shell-demo-client-trials.ts";
import {
  DELIVERABLE_MODULES,
  useDeliverablesDemo,
  withDemoDeliverables,
} from "./shell-demo-deliverables.ts";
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
  const stage = STAGES[query().get("stage") ?? "idee"] ?? "idea";
  // `&spec=next` (KO-608): v0.1.0 signed and live, v0.2.0 handed to her with what changes.
  const next = query().get("spec") === "next";
  const release = next ? { version: "0.2.0", signed: "0.1.0", live: true } : null;
  // `&design=sent|change|validated` (KO-703): the charte Awa sent her, in "Votre projet" under "À quoi il ressemble".
  const design = clientDesignDemoOf(query().get("design"));
  // From her validation on, the Functional spec joins "Votre projet" (KO-507), and the Design's charte once sent to her
  // (KO-703): preview modules, which the desktop's loader leaves out without an API to list them, so the demo loads them.
  const [preview, setPreview] = useState(NO_WORKSPACE_MODULES);
  const later = (stage !== "idea" && stage !== "framing") || design !== null;
  useEffect(() => {
    if (later) void loadWorkspaceModules().then(setPreview);
  }, [later]);
  const translate = useMemo(
    () =>
      createTranslator([
        kitMessages,
        webMessages,
        ...workspace.catalogs,
        ...preview.catalogs,
      ]).forLocale(locale),
    [locale, workspace.catalogs, preview.catalogs],
  );
  const functional = preview.modules.find((module) => module.id === "functional");
  // `&deliverables=fige` (KO-1312): v0.1.0 handed to her holds the Data and the Technical frozen, each with Koklo's
  // summary, under `Comment l’agence le construit` (boards FinMarieDonnees, FinMarieTechnique).
  const deliverablesOn = query().get("deliverables") === "fige";
  const deliverables = useDeliverablesDemo(
    deliverablesOn,
    preview.modules,
    preview.catalogs,
    "client",
  );
  const deliverableModules = useMemo(
    () =>
      deliverables
        ? preview.modules.filter((module) => DELIVERABLE_MODULES.includes(module.id))
        : [],
    [deliverables, preview.modules],
  );
  const designModule = design
    ? preview.modules.find((module) => module.id === "design")
    : undefined;
  // From the construction on, her `Avancement` is the Tickets module's shared view (KO-912, boards FinMarieAvancement*).
  const building = stage === "construction";
  const ticketsModule = building
    ? preview.modules.find((module) => module.id === "tickets")
    : undefined;
  // From the acceptance on, her `Vos essais` is the Acceptance module's shared view (KO-1005, boards FinMarieEssais*).
  const trying = stage === "acceptance";
  const acceptanceModule = trying
    ? preview.modules.find((module) => module.id === "acceptance")
    : undefined;
  const shared = useMemo(
    () => [
      ...workspace.modules,
      ...(functional ? [functional] : []),
      ...(designModule ? [designModule] : []),
      ...deliverableModules,
      ...(ticketsModule ? [ticketsModule] : []),
      ...(acceptanceModule ? [acceptanceModule] : []),
    ],
    [
      workspace.modules,
      functional,
      designModule,
      deliverableModules,
      ticketsModule,
      acceptanceModule,
    ],
  );
  const enabled = useMemo(
    () => [
      "idea",
      "functional",
      ...(design ? ["design"] : []),
      ...deliverableModules.map((module) => module.id),
      ...(building ? ["tickets"] : []),
      ...(trying ? ["acceptance"] : []),
    ],
    [design, deliverableModules, building, trying],
  );
  const proposalLabels = useProposalLabels();
  const proposalErrorText = useProposalErrorText();
  const host = useMemo(
    () =>
      withDemoTrials(
        withDemoProgress(
          withDemoDeliverables(
            withDemoClientDesign(
              withDemoClientSpec(
                demoIdeaHost({ proposalLabels, proposalErrorText }, "client"),
                query().get("spec") === "signable"
                  ? "signable"
                  : query().get("spec") === "signed"
                    ? "signed"
                    : next
                      ? "next"
                      : null,
              ),
              design,
            ),
            deliverables,
          ),
        ),
        trialsDemoOf(query().get("trials")),
      ),
    [proposalLabels, proposalErrorText, next, design, deliverables],
  );
  // What waits for her comes from the apps' own words, as on her real desktop. At her idea, Awa answered Marie's comment
  // on the second page: the demo hands the module's function the comments a real read would give. At her validation,
  // the Functional spec says how many groups are left (KO-507), read through the demo host.
  const [waiting, setWaiting] = useState<readonly ShellWaitingItem[]>([]);
  useEffect(() => {
    const sources = [
      ...(stage === "idea"
        ? attentionSourcesOf(workspace.modules, ["idea"])
        : stage === "validation"
          ? attentionSourcesOf(shared, ["idea", "functional"], stage).filter(({ attention }) =>
              attention.operation.startsWith("functional."),
            )
          : []),
      // Her trials left and the report to sign (KO-1012), read through the demo host.
      ...(trying
        ? attentionSourcesOf(shared, ["idea", "acceptance"], stage).filter(({ attention }) =>
            attention.operation.startsWith("acceptance."),
          )
        : []),
      // The charte to validate (KO-703), read through the demo host.
      ...(design
        ? attentionSourcesOf(shared, ["idea", "design"], stage).filter(({ attention }) =>
            attention.operation.startsWith("design."),
          )
        : []),
    ];
    let live = true;
    Promise.all(
      sources.map(async ({ appId, attention }) => {
        const output =
          stage === "idea" && attention.operation.startsWith("idea.")
            ? { comments: demoIdeaComments(true) }
            : await host.call(attention.operation, { projectId: DEMO_PROJECT_ID });
        return (await attention.load())
          .default(output, locale)
          .map((item) => ({ ...item, app: appId }));
      }),
    ).then((lists) => live && setWaiting(lists.flat()));
    return () => {
      live = false;
    };
  }, [workspace.modules, shared, host, stage, locale, design, trying]);
  // Her campaign (KO-1012): the desktop's lead, steps, card and tiles, read through the demo host.
  const [trials, setTrials] = useState<ClientTrials>(null);
  useEffect(() => {
    if (!trying) return;
    let live = true;
    void host
      .call<{ campaign: ClientTrials }>("acceptance.clientWindow", { projectId: DEMO_PROJECT_ID })
      .then((read) => live && setTrials(read.campaign));
    return () => {
      live = false;
    };
  }, [host, trying]);
  const modules = useMemo(
    () => [...clientDesktopModules(shared, enabled, stage), clientSettingsModule],
    [shared, enabled, stage],
  );
  const kokloApps = useMemo(() => kokloAppsOf(workspace.modules, ["idea"]), [workspace.modules]);
  // `?open=idea` starts with "Votre projet" open (FinMarieIdee); with `&design=`, "La charte" is one click away (KO-703).
  // `?open=idea` opens "Votre projet", `?open=tickets` her `Avancement` (KO-912), `?open=acceptance` her `Vos essais`
  // (KO-1005); `&at=` opens it on that page.
  const [windows, setWindows] = useState<WindowsParams>(() => {
    const open = query().get("open");
    const at = query().get("at");
    return open === "idea" || open === "tickets" || open === "acceptance"
      ? { w: open, f: open, ...(at ? { at } : {}) }
      : {};
  });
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
    release,
    trials,
  });
  const breadcrumb: Crumb[] = [
    {
      id: "project",
      strong: true,
      label: m["web.devShell.crumb.project"](),
      // The version handed to her, or the one prepared after one she signed (KO-506, KO-608).
      badge: clientBadgeOf(m, stage, {
        version: stage === "validation" ? (next ? "0.2.0" : "0.1.0") : null,
        release,
        accepted: trials?.state === "signed",
      }),
      ...(stage === "validation" ? { badgeTone: "waiting" as const } : {}),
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
        can={(permission) =>
          /\.(read|comment|validate|clientRead|clientTry|sign)$/.test(permission)
        }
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
        appStatus={clientAppStatus(m, stage, waiting.length > 0, release, trials)}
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
