import { bindMessages } from "@koklo/kit";
import {
  type AppWindowProps,
  useKokloPage,
  useModuleHost,
  useShell,
  WindowBreadcrumb,
  type WindowCrumb,
  WindowSidebarSection,
} from "@koklo/shell";
import { Button, SkeletonList, useAnnounce, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SystemEdit } from "../../domain/edit.ts";
import { designMessages } from "../../messages.ts";
import type { Brief } from "../../operations/brief.ts";
import type { DesignOverview, SystemRead } from "../../operations/read.ts";
import { CharterPage } from "./charte.tsx";
import { EditPage, type SaveResult } from "./edit.tsx";
import { EmptyOverview, Overview, ProposeButton } from "./overview.tsx";
import { ProposalPage, type Proposing, type SystemChange } from "./proposal.tsx";
import { type ScreenAdd, ScreenListPage, type ScreenListRead } from "./screen-list.tsx";
import {
  JourneyPage,
  readScreensAddress,
  ScreensPage,
  type ScreensRead,
  withScreensAddress,
} from "./screens.tsx";
import { ScreenSheetPage, type SheetPatch, type SheetSaveResult } from "./sheet.tsx";
import { H1, HEADING, LEAD, PAGE } from "./styles.ts";
import {
  type SupportSaveResult,
  type SupportSet,
  SupportsPage,
  type SupportsRead,
} from "./supports.tsx";
import { capitalized, clientOf, type Messages } from "./words.ts";

/** The Mockups app (KO-801), which draws the screens this window lists: a screen's sheet opens it. */
const MOCKUPS_APP = "mockups";

/** The pages of the window, from its address. */
export type Place =
  | { readonly page: "overview" }
  | { readonly page: "system" }
  | { readonly page: "edit" }
  | { readonly page: "supports" }
  | { readonly page: "screens" }
  | { readonly page: "journey"; readonly journey: string }
  | { readonly page: "screen"; readonly screen: string };

export function placeOf(path: string, params: Readonly<Record<string, string>>): Place {
  const route = path.split("?")[0] ?? "/";
  if (route.startsWith("/journey/") && params.journey) {
    return { page: "journey", journey: params.journey };
  }
  if (route.startsWith("/screen/") && params.screen)
    return { page: "screen", screen: params.screen };
  if (route === "/system") return { page: "system" };
  if (route === "/system/edit") return { page: "edit" };
  if (route === "/supports") return { page: "supports" };
  if (route === "/screens") return { page: "screens" };
  return { page: "overview" };
}

/** The Design's overview, read again when something changed here or elsewhere; what was read stays meanwhile. */
function useOverview() {
  const { projectId, call, onChanged } = useModuleHost();
  const [data, setData] = useState<DesignOverview>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    call<DesignOverview>("design.overview", { projectId }).then(
      (read) => mine === latest.current && setData(read),
      () => mine === latest.current && setFailed(true),
    );
  }, [call, projectId]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { data, failed, reload };
}

interface SystemAnswer {
  readonly canWrite: boolean;
  readonly system: SystemRead | null;
  readonly client: string | null;
  /** The client's company, the product the charte is for (KO-704). */
  readonly product?: string | null;
  /** The changes the client asked for (KO-703). */
  readonly changes?: readonly SystemChange[];
}

/** The design system, read while the Charte page is open, and again when something changed. */
function useSystem(open: boolean) {
  const { projectId, call, onChanged } = useModuleHost();
  const [data, setData] = useState<SystemAnswer>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    if (!open) return;
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    call<SystemAnswer>("design.system", { projectId }).then(
      (read) => mine === latest.current && setData(read),
      () => mine === latest.current && setFailed(true),
    );
  }, [call, projectId, open]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { data, failed, reload };
}

/** The supports, read while the Supports page is open, and again when something changed (KO-706). */
function useSupports(open: boolean) {
  const { projectId, call, onChanged } = useModuleHost();
  const [data, setData] = useState<SupportsRead>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    if (!open) return;
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    call<SupportsRead>("design.supports", { projectId }).then(
      (read) => mine === latest.current && setData(read),
      () => mine === latest.current && setFailed(true),
    );
  }, [call, projectId, open]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { data, failed, reload };
}

/** The list of screens, read while it is open, and again when something changed (KO-707). */
function useScreenList(open: boolean) {
  const { projectId, call, onChanged } = useModuleHost();
  const [data, setData] = useState<ScreenListRead>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    if (!open) return;
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    call<ScreenListRead>("design.screenList", { projectId }).then(
      (read) => mine === latest.current && setData(read),
      () => mine === latest.current && setFailed(true),
    );
  }, [call, projectId, open]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { data, failed, reload };
}

/**
 * The screens of the version picked (KO-708), read while the Écrans page, a journey or a screen is open, and again when
 * something changed. `all` reads every screen.
 */
function useScreens(open: boolean, version: string) {
  const { projectId, call, onChanged } = useModuleHost();
  const [data, setData] = useState<{ version: string; read: ScreensRead }>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    if (!open) return;
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    call<ScreensRead>("design.screens", {
      projectId,
      ...(version === "all" ? {} : { versionId: version }),
    }).then(
      (read) => mine === latest.current && setData({ version, read }),
      () => mine === latest.current && setFailed(true),
    );
  }, [call, projectId, open, version]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  // What was read for another version is not shown for this one.
  return { data: data?.version === version ? data.read : undefined, failed, reload };
}

/**
 * A screen's sheet (KO-709), read while it is open, and again when something changed; `versionId` reads it as a later
 * version has it (`?at=` from the Changes tab, or the version picked). `missing` when the screen does not exist.
 */
function useBrief(screen: string | undefined, versionId: string | undefined) {
  const { projectId, call, onChanged, errorOf } = useModuleHost();
  const [data, setData] = useState<{ key: string; read: Brief }>();
  const [failed, setFailed] = useState<"failed" | "missing">();
  const latest = useRef(0);
  const key = `${screen ?? ""}@${versionId ?? ""}`;
  const reload = useCallback(() => {
    if (!screen) return;
    latest.current += 1;
    const mine = latest.current;
    setFailed(undefined);
    call<Brief>("design.brief", {
      projectId,
      screenId: screen,
      ...(versionId ? { versionId } : {}),
    }).then(
      (read) => mine === latest.current && setData({ key, read }),
      (error) =>
        mine === latest.current &&
        setFailed(errorOf(error)?.key === "design.error.noScreen" ? "missing" : "failed"),
    );
  }, [call, errorOf, projectId, screen, versionId, key]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  // What was read for another screen or version is not shown for this one.
  return { data: data?.key === key ? data.read : undefined, failed, reload };
}

/**
 * The Charte page: the design system Koklo proposed (FinDesignProposition, KO-702), accepted and sent to the client
 * (FinDesignPropositionAcceptee, KO-703), the charte she validated (FinDesignCharte, KO-704), or the button to ask for
 * one while there is none.
 */
function SystemPage({
  read,
  failed,
  onRetry,
  proposing,
  onPropose,
  onDismiss,
  onAccept,
  onSend,
  onAskKoklo,
  onAddKey,
  onEdit,
  m,
}: {
  read: SystemAnswer | undefined;
  failed: boolean;
  onRetry(): void;
  proposing: Proposing;
  onPropose(direction: string): void;
  onDismiss(): Promise<void>;
  onAccept(): Promise<void>;
  onSend(): Promise<void>;
  onAskKoklo(): void;
  onAddKey(): void;
  onEdit(): void;
  m: Messages;
}) {
  if (!read) {
    return (
      <div style={PAGE}>
        <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span>{failed ? m["design.load.failed"]() : m["design.load.loading"]()}</span>
          <Button onClick={onRetry}>{m["design.load.retry"]()}</Button>
        </div>
      </div>
    );
  }
  const { system } = read;
  if (system?.state === "validated") {
    return <CharterPage read={{ ...read, system }} onAskKoklo={onAskKoklo} onEdit={onEdit} m={m} />;
  }
  if (system) {
    return (
      <ProposalPage
        read={{ ...read, system }}
        proposing={proposing}
        onPropose={onPropose}
        onDismiss={onDismiss}
        onAccept={onAccept}
        onSend={onSend}
        onEdit={onEdit}
        onAddKey={onAddKey}
        m={m}
      />
    );
  }
  return (
    <div style={PAGE}>
      <div style={{ ...HEADING, gap: 12, alignItems: "flex-start" }}>
        <h1 style={H1}>{m["design.sidebar.system"]()}</h1>
        <p style={{ ...LEAD, maxInlineSize: 640 }}>{m["design.proposal.none"]()}</p>
        {read.canWrite ? (
          <ProposeButton
            proposing={proposing}
            onPropose={() => onPropose("")}
            onAddKey={onAddKey}
            m={m}
          />
        ) : null}
      </div>
    </div>
  );
}

/** What the sidebar counts: the screens of a version, and its journeys with theirs. */
interface SidebarCounts {
  readonly total: number;
  readonly journeys: readonly {
    readonly id: string;
    readonly title: string;
    readonly count: number;
  }[];
}

/**
 * Écrans, with its count, then one line per journey with its own (board FinDesign). They count the screens of the
 * version the page shows (board FinDesignV2: v0.2.0's two), else those of the version the desktop follows; a journey
 * with none is left out.
 */
function DesignSidebar({
  counts,
  place,
  screenJourney,
  browse,
  m,
}: {
  counts: SidebarCounts | undefined;
  place: Place;
  /** The journey of the screen whose sheet is open (board FinDesignFiche: Réserver stays current). */
  screenJourney: string | undefined;
  /** Opens the Écrans page or a journey, the version picked going along. */
  browse(route: string): void;
  m: Messages;
}) {
  return (
    <WindowSidebarSection
      label={m["design.sidebar.journeys"]()}
      hideLabel
      entries={[
        {
          id: "screens",
          label: m["design.sidebar.screens"](),
          icon: "web",
          // "Écrans 0" in the empty state too (KO-701's acceptance criteria).
          count: counts?.total ?? 0,
          current: place.page === "screens",
          onSelect: () => browse("/screens"),
          children: (counts?.journeys ?? [])
            .filter((journey) => journey.count > 0)
            .map((journey) => ({
              id: journey.id,
              label: journey.title,
              count: journey.count,
              current:
                (place.page === "journey" && place.journey === journey.id) ||
                (place.page === "screen" && screenJourney === journey.id),
              onSelect: () => browse(`/journey/${encodeURIComponent(journey.id)}`),
            })),
        },
      ]}
    />
  );
}

/**
 * The Design window (KO-701): Aperçu, Charte, Supports, Écrans with its count and one line per journey in its sidebar;
 * the overview at `/`, or the empty state before anything exists; the Charte (KO-703, KO-704, KO-705) and the Supports
 * (KO-706). Écrans and the journeys come with their ticket (KO-708).
 */
export default function DesignScreen({ path, params, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(designMessages, locale), [locale]);
  const host = useModuleHost();
  const { openApp, openPanel, hasApp } = useShell();
  const announce = useAnnounce();
  const place = placeOf(path, params);
  const { data, failed, reload } = useOverview();
  const charteOpen = place.page === "system" || place.page === "edit";
  const system = useSystem(charteOpen);
  const supports = useSupports(place.page === "supports");
  // The Écrans entry opens the list of screens while the team has not validated it (KO-707); then the screens (KO-708).
  const listOpen =
    place.page === "screens" &&
    data !== undefined &&
    (!data.list || data.list.state === "proposed");
  const screenList = useScreenList(listOpen);
  const [listProposing, setListProposing] = useState<Proposing>({ kind: "idle" });
  // The version the desktop follows names what a support is left out of (KO-706).
  const version = host.version ?? data?.version ?? null;
  // The screens by journey and by version (KO-708): the version picked in the version filter is in the address, else the
  // desktop's; `all` for every version, and for a project without versions.
  const address = readScreensAddress(path);
  const browsing =
    data !== undefined &&
    ((place.page === "screens" && !listOpen) ||
      place.page === "journey" ||
      place.page === "screen");
  const picked = address.version ?? version ?? "all";
  const screens = useScreens(browsing, picked);
  const browse = (route: string, page = 1) =>
    navigate(withScreensAddress(route, { version: address.version, page }));
  const sidebarCounts: SidebarCounts | undefined =
    browsing && screens.data
      ? {
          total: screens.data.screens.filter((screen) => screen.dismissed === null).length,
          journeys: screens.data.journeys,
        }
      : data
        ? { total: data.screens.total, journeys: data.journeys }
        : undefined;
  // A screen's sheet (KO-709): as the version asked has it (`?at=` from the Changes tab), else the version picked.
  const sheetAt =
    new URLSearchParams(path.split("?")[1] ?? "").get("at")?.replace(/^v/, "") ??
    (address.version === "all" ? undefined : address.version);
  const brief = useBrief(place.page === "screen" ? place.screen : undefined, sheetAt);
  const shownScreen =
    place.page === "screen"
      ? screens.data?.screens.find((item) => item.id === place.screen)
      : undefined;
  const screenJourney = brief.data?.screen.journey?.id ?? shownScreen?.journey ?? undefined;
  const [proposing, setProposing] = useState<Proposing>({ kind: "idle" });
  // Until the client validates it, the page is Koklo's proposal (FinDesignProposition, FinDesignPropositionAcceptee);
  // once she has, the charte (FinDesignCharte, KO-704).
  const proposal =
    system.data?.system && system.data.system.state !== "validated"
      ? system.data.system
      : undefined;
  const charte = system.data?.system?.state === "validated" ? system.data.system : undefined;
  const charteTitle = system.data?.product
    ? m["design.charte.title"]({ product: system.data.product })
    : m["design.charte.titleAlone"]();
  const titles: Record<
    Exclude<Place["page"], "overview" | "journey" | "edit" | "screen">,
    string
  > = {
    system: m["design.sidebar.system"](),
    supports: m["design.sidebar.supports"](),
    screens: m["design.sidebar.screens"](),
  };
  const journeyTitle = (id: string) =>
    (screens.data?.journeys ?? data?.journeys ?? []).find((item) => item.id === id)?.title ?? id;
  const journey =
    place.page === "journey"
      ? (screens.data?.journeys ?? data?.journeys)?.find((item) => item.id === place.journey)
      : undefined;
  const trail: WindowCrumb[] = [
    { id: "framing", label: m["design.trail.framing"](), onSelect: () => openApp("framing") },
    {
      id: "design",
      label: m["design.app.title"](),
      ...(place.page === "overview" ? {} : { onSelect: () => navigate("/") }),
    },
    ...(place.page === "system" && proposal
      ? [{ id: "system", label: m["design.proposal.trail"]() }]
      : place.page === "edit"
        ? [
            { id: "system", label: titles.system, onSelect: () => navigate("/system") },
            { id: "edit", label: m["design.edit.trail"]() },
          ]
        : listOpen
          ? [
              {
                id: "screens",
                label: data?.list ? m["design.list.title"]() : m["design.list.titleNone"](),
              },
            ]
          : place.page === "journey"
            ? [
                { id: "screens", label: titles.screens, onSelect: () => browse("/screens") },
                { id: "journey", label: journey?.title ?? place.journey },
              ]
            : place.page === "screen"
              ? [
                  { id: "screens", label: titles.screens, onSelect: () => browse("/screens") },
                  ...(screenJourney
                    ? [
                        {
                          id: "journey",
                          label: journeyTitle(screenJourney),
                          onSelect: () => browse(`/journey/${encodeURIComponent(screenJourney)}`),
                        },
                      ]
                    : []),
                  { id: "screen", label: place.screen },
                ]
              : place.page === "overview"
                ? []
                : [{ id: place.page, label: titles[place.page] }]),
  ];
  // Koklo knows what "this" is: the proposal, the charte with its revision ("Demander à Koklo", KO-704), or the charte
  // being edited ("Ou demander à Koklo", KO-705).
  const edited = place.page === "edit" ? system.data?.system : undefined;
  useKokloPage(
    edited
      ? {
          title: m["design.edit.title"](),
          subject: { deliverable: "design", page: "systemEdit", revision: String(edited.revision) },
        }
      : place.page === "system" && proposal
        ? {
            title: m["design.proposal.trail"](),
            subject: { deliverable: "design", page: "system" },
          }
        : charteOpen && charte
          ? {
              title: charteTitle,
              subject: { deliverable: "design", page: "system", revision: String(charte.revision) },
            }
          : place.page === "supports"
            ? {
                title: m["design.sidebar.supports"](),
                subject: { deliverable: "design", page: "supports" },
              }
            : listOpen
              ? {
                  title: m["design.list.title"](),
                  subject: { deliverable: "design", page: "screenList" },
                }
              : browsing
                ? {
                    title:
                      place.page === "journey"
                        ? (journey?.title ?? place.journey)
                        : place.page === "screen"
                          ? brief.data
                            ? `${brief.data.screen.id} · ${brief.data.screen.title}`
                            : place.screen
                          : m["design.screens.title"](),
                    subject: {
                      deliverable: "design",
                      page: place.page,
                      ...(place.page === "journey" ? { journey: place.journey } : {}),
                      ...(place.page === "screen" ? { screen: place.screen } : {}),
                      version: picked,
                    },
                  }
                : undefined,
  );
  const changed = () => {
    if (host.changed) host.changed();
    else {
      reload();
      system.reload();
      supports.reload();
      screenList.reload();
      screens.reload();
      brief.reload();
    }
  };
  // `Figer pour v0.1.0` (KO-711): the Framing freezes the Design for the current version.
  const freeze = async (number: string): Promise<string | null> => {
    try {
      await host.call("framing.freeze", {
        projectId: host.projectId,
        deliverable: "design",
        version: number,
      });
      changed();
      return null;
    } catch (error) {
      // The Framing's refusal, said in the Design's words (the desktop translates only its own catalogs, KO-1218).
      const refused = host.errorOf(error);
      if (refused?.key === "framing.error.designNotReady") {
        return m["design.freeze.notReady"]({
          version: number,
          count: Number(refused.params.count ?? 0),
        });
      }
      return host.proposalErrorText(error) ?? m["design.freeze.retry"]();
    }
  };
  const setLogo = async (logo: string | null) => {
    await host.call("design.setLogo", { projectId: host.projectId, logo });
    changed();
  };
  // Koklo proposes in the window (KO-702): the page stays usable, what was there stays until the new one is written.
  const propose = async (direction: string) => {
    setProposing({ kind: "running", another: Boolean(data?.system) });
    try {
      await host.call("design.proposeSystem", { projectId: host.projectId, direction });
      setProposing({ kind: "idle" });
      changed();
      if (place.page !== "system") navigate("/system");
    } catch (error) {
      setProposing({
        kind: "failed",
        key: host.errorOf(error)?.key ?? "",
        text: host.proposalErrorText(error) ?? m["design.proposal.failed"](),
      });
    }
  };
  const accept = async () => {
    await host.call("design.acceptSystem", { projectId: host.projectId });
    changed();
  };
  const send = async () => {
    await host.call("design.sendSystem", { projectId: host.projectId });
    changed();
  };
  const dismiss = async () => {
    await host.call("design.dismissSystem", { projectId: host.projectId });
    setProposing({ kind: "idle" });
    changed();
    navigate("/");
  };
  const addKey = () => openApp("settings");
  // The list of screens (KO-707): Koklo proposes it in the window, what was there stays until the new one is written.
  const proposeScreens = async () => {
    setListProposing({ kind: "running", another: (screenList.data?.rows.length ?? 0) > 0 });
    try {
      await host.call("design.proposeScreens", { projectId: host.projectId });
      setListProposing({ kind: "idle" });
      changed();
    } catch (error) {
      setListProposing({
        kind: "failed",
        key: host.errorOf(error)?.key ?? "",
        text: host.proposalErrorText(error) ?? m["design.list.failed"](),
      });
    }
  };
  const addScreen = async (add: ScreenAdd) => {
    try {
      await host.call("design.addScreen", { projectId: host.projectId, ...add });
      announce(m["design.list.addedNow"]({ title: add.title }));
      changed();
      return true;
    } catch {
      return false;
    }
  };
  const dismissScreen = async (screenId: string, reason: string) => {
    const out = await host.call<{ title: string }>("design.dismissScreen", {
      projectId: host.projectId,
      screenId,
      reason,
    });
    announce(m["design.list.dismissedNow"]({ title: out.title }));
    changed();
  };
  const restoreScreen = async (screenId: string) => {
    const out = await host.call<{ title: string }>("design.restoreScreen", {
      projectId: host.projectId,
      screenId,
    });
    announce(m["design.list.restoredNow"]({ title: out.title }));
    changed();
  };
  // `Valider la liste`: the kept screens are numbered, then the Écrans page (KO-708) takes the entry over.
  const validateList = async () => {
    try {
      const out = await host.call<{ screens: number }>("design.validateScreenList", {
        projectId: host.projectId,
      });
      announce(m["design.list.validated"]({ count: out.screens }));
      changed();
      navigate("/screens");
      return true;
    } catch {
      return false;
    }
  };
  // "Enregistrer" (KO-705): the next revision, then the Charte page; a revision saved meanwhile is the conflict state.
  const save = async (edit: SystemEdit, baseRevision: number): Promise<SaveResult> => {
    try {
      const out = await host.call<{ system: SystemRead }>("design.updateSystem", {
        projectId: host.projectId,
        baseRevision,
        ...edit,
      });
      announce(m["design.edit.saved"]({ revision: out.system.revision }));
      changed();
      navigate("/system");
      return { kind: "saved" };
    } catch (error) {
      const key = host.errorOf(error)?.key;
      if (key === "design.error.systemChanged" || key === "kit.error.conflict") {
        system.reload();
        return { kind: "conflict" };
      }
      if (key === "design.error.editInvalid") return { kind: "invalid" };
      if (key === "design.error.unchanged") {
        navigate("/system");
        return { kind: "saved" };
      }
      return { kind: "failed" };
    }
  };
  // A screen's sheet edited in place (KO-709): one field at a time, at the version read.
  const saveSheet = async (patch: SheetPatch): Promise<SheetSaveResult> => {
    const read = brief.data;
    if (!read) return "failed";
    try {
      await host.call("design.updateScreen", {
        projectId: host.projectId,
        screenId: read.screen.id,
        baseVersion: read.screen.baseVersion,
        ...(read.screen.at ? { versionId: read.screen.at } : {}),
        ...patch,
      });
      announce(m["design.sheet.saved"]({ id: read.screen.id }));
      changed();
      return "saved";
    } catch (error) {
      const key = host.errorOf(error)?.key;
      if (key === "kit.error.conflict") {
        brief.reload();
        return "conflict";
      }
      return key === "design.error.versionLocked" ? "locked" : "failed";
    }
  };
  // A row's sheet (KO-706): one support's priority and whether the client validates on it.
  const saveSupport = async (set: SupportSet): Promise<SupportSaveResult> => {
    try {
      await host.call("design.setSupports", { projectId: host.projectId, supports: [set] });
      announce(m["design.supports.saved"]());
      changed();
      return "saved";
    } catch (error) {
      const key = host.errorOf(error)?.key;
      if (key === "design.error.supportsUnchanged") return "saved";
      return key === "design.error.supportsNoneKept" ? "noneKept" : "failed";
    }
  };
  const head = (
    <>
      <WindowBreadcrumb label={m["design.trail.label"]()} items={trail} />
      <DesignSidebar
        counts={sidebarCounts}
        place={place}
        screenJourney={screenJourney}
        browse={browse}
        m={m}
      />
    </>
  );
  if (!data) {
    return (
      <>
        {head}
        <div style={PAGE}>
          {failed ? (
            <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span>{m["design.load.failed"]()}</span>
              <Button onClick={reload}>{m["design.load.retry"]()}</Button>
            </div>
          ) : (
            <SkeletonList label={m["design.load.loading"]()} />
          )}
        </div>
      </>
    );
  }
  return (
    <>
      {head}
      {(place.page === "system" && (system.data || system.failed)) ||
      (place.page === "edit" && !system.data && system.failed) ? (
        <SystemPage
          read={system.data}
          failed={system.failed}
          onRetry={system.reload}
          proposing={proposing}
          onPropose={(direction) => void propose(direction)}
          onDismiss={dismiss}
          onAccept={accept}
          onSend={send}
          onAskKoklo={() => openPanel("koklo")}
          onAddKey={addKey}
          onEdit={() => navigate("/system/edit")}
          m={m}
        />
      ) : place.page === "edit" && system.data?.system && !system.data.canWrite ? (
        <div style={PAGE}>
          <div style={{ ...HEADING, gap: 4 }}>
            <h1 style={H1}>{m["design.edit.title"]()}</h1>
            <p style={LEAD}>{m["design.edit.readOnly"]()}</p>
          </div>
        </div>
      ) : place.page === "edit" && system.data?.system ? (
        <EditPage
          read={{ ...system.data, system: system.data.system }}
          onCancel={() => navigate("/system")}
          onSave={save}
          onAskKoklo={() => openPanel("koklo")}
          m={m}
        />
      ) : place.page === "edit" && system.data ? (
        <SystemPage
          read={system.data}
          failed={false}
          onRetry={system.reload}
          proposing={proposing}
          onPropose={(direction) => void propose(direction)}
          onDismiss={dismiss}
          onAccept={accept}
          onSend={send}
          onAskKoklo={() => openPanel("koklo")}
          onAddKey={addKey}
          onEdit={() => navigate("/system/edit")}
          m={m}
        />
      ) : charteOpen ? (
        <div style={PAGE}>
          <SkeletonList label={m["design.load.loading"]()} />
        </div>
      ) : place.page === "supports" ? (
        <SupportsPage
          read={supports.data}
          failed={supports.failed}
          onRetry={supports.reload}
          version={version}
          client={capitalized(clientOf(m, data))}
          onSave={saveSupport}
          m={m}
        />
      ) : listOpen ? (
        <ScreenListPage
          read={screenList.data}
          failed={screenList.failed}
          onRetry={screenList.reload}
          client={capitalized(clientOf(m, data))}
          proposing={listProposing}
          onPropose={() => void proposeScreens()}
          onAdd={addScreen}
          onDismiss={dismissScreen}
          onRestore={restoreScreen}
          onValidate={validateList}
          onOpenSystem={() => navigate("/system")}
          onAddKey={addKey}
          m={m}
        />
      ) : place.page === "screens" ? (
        <ScreensPage
          read={screens.data}
          failed={screens.failed}
          onRetry={screens.reload}
          version={picked}
          onVersion={(next) => navigate(withScreensAddress("/screens", { version: next, page: 1 }))}
          page={address.page}
          onPage={(page) => browse("/screens", page)}
          onOpen={(id) => browse(`/journey/${encodeURIComponent(id)}`)}
          m={m}
        />
      ) : place.page === "journey" ? (
        <JourneyPage
          journeyId={place.journey}
          read={screens.data}
          failed={screens.failed}
          onRetry={screens.reload}
          version={picked}
          onVersion={(next) =>
            navigate(
              withScreensAddress(`/journey/${encodeURIComponent(place.journey)}`, {
                version: next,
                page: 1,
              }),
            )
          }
          page={address.page}
          onPage={(page) => browse(`/journey/${encodeURIComponent(place.journey)}`, page)}
          client={capitalized(clientOf(m, data))}
          onBack={() => browse("/screens")}
          onOpen={(id) => browse(`/screen/${encodeURIComponent(id)}`)}
          m={m}
        />
      ) : place.page === "screen" ? (
        <ScreenSheetPage
          key={`${place.screen}@${sheetAt ?? ""}`}
          screen={place.screen}
          read={brief.data}
          failed={brief.failed === "failed"}
          missing={brief.failed === "missing"}
          onRetry={brief.reload}
          client={capitalized(clientOf(m, data))}
          onSave={saveSheet}
          {...(hasApp(MOCKUPS_APP)
            ? {
                onOpenMockups: () =>
                  openApp(MOCKUPS_APP, `/screen/${encodeURIComponent(place.screen)}`),
              }
            : {})}
          m={m}
        />
      ) : data.empty ? (
        <EmptyOverview
          data={data}
          proposing={proposing}
          onPropose={() => void propose("")}
          onAddKey={addKey}
          onLogo={setLogo}
          m={m}
        />
      ) : (
        <Overview
          data={{ ...data, version }}
          onOpen={navigate}
          onFreeze={freeze}
          {...(hasApp(MOCKUPS_APP)
            ? {
                onOpenMockups: (id: string) =>
                  openApp(MOCKUPS_APP, `/screen/${encodeURIComponent(id)}`),
              }
            : {})}
          m={m}
        />
      )}
    </>
  );
}
