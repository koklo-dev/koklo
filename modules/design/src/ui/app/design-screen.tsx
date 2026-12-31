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
import type { DesignOverview, SystemRead } from "../../operations/read.ts";
import { CharterPage } from "./charte.tsx";
import { EditPage, type SaveResult } from "./edit.tsx";
import { EmptyOverview, Overview, ProposeButton } from "./overview.tsx";
import { ProposalPage, type Proposing, type SystemChange } from "./proposal.tsx";
import { type ScreenAdd, ScreenListPage, type ScreenListRead } from "./screen-list.tsx";
import { H1, HEADING, LEAD, PAGE } from "./styles.ts";
import {
  type SupportSaveResult,
  type SupportSet,
  SupportsPage,
  type SupportsRead,
} from "./supports.tsx";
import { capitalized, clientOf, type Messages } from "./words.ts";

/** The pages of the window, from its address. */
export type Place =
  | { readonly page: "overview" }
  | { readonly page: "system" }
  | { readonly page: "edit" }
  | { readonly page: "supports" }
  | { readonly page: "screens" }
  | { readonly page: "journey"; readonly journey: string };

export function placeOf(path: string, params: Readonly<Record<string, string>>): Place {
  const route = path.split("?")[0] ?? "/";
  if (route.startsWith("/journey/") && params.journey) {
    return { page: "journey", journey: params.journey };
  }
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

/** A page whose content comes with a later ticket of the sprint: its title, its sentence, and that it is coming. */
function Placeholder({ title, lead, m }: { title: string; lead: string; m: Messages }) {
  return (
    <div style={PAGE}>
      <div style={HEADING}>
        <h1 style={H1}>{title}</h1>
        <p style={LEAD}>{lead}</p>
      </div>
      <p style={{ ...LEAD, fontSize: 14 }}>{m["design.placeholder.soon"]()}</p>
    </div>
  );
}

function PlaceholderOf({ place, data, m }: { place: Place; data: DesignOverview; m: Messages }) {
  if (place.page === "screens") {
    return (
      <Placeholder
        title={m["design.sidebar.screens"]()}
        lead={m["design.placeholder.screens"]()}
        m={m}
      />
    );
  }
  const journey =
    place.page === "journey" ? data.journeys.find((item) => item.id === place.journey) : undefined;
  const count = journey?.count ?? 0;
  return (
    <Placeholder
      title={journey?.title ?? (place.page === "journey" ? place.journey : "")}
      lead={m["design.placeholder.journeyCount"]({ count })}
      m={m}
    />
  );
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

/** Écrans, with its count, then one line per journey with its own (board FinDesign). */
function DesignSidebar({
  data,
  place,
  navigate,
  m,
}: {
  data: DesignOverview | undefined;
  place: Place;
  navigate(path: string): void;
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
          count: data?.screens.total ?? 0,
          current: place.page === "screens",
          onSelect: () => navigate("/screens"),
          children: (data?.journeys ?? []).map((journey) => ({
            id: journey.id,
            label: journey.title,
            count: journey.count,
            current: place.page === "journey" && place.journey === journey.id,
            onSelect: () => navigate(`/journey/${encodeURIComponent(journey.id)}`),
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
  const { openApp, openPanel } = useShell();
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
  const titles: Record<Exclude<Place["page"], "overview" | "journey" | "edit">, string> = {
    system: m["design.sidebar.system"](),
    supports: m["design.sidebar.supports"](),
    screens: m["design.sidebar.screens"](),
  };
  const journey =
    place.page === "journey" ? data?.journeys.find((item) => item.id === place.journey) : undefined;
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
                { id: "screens", label: titles.screens, onSelect: () => navigate("/screens") },
                { id: "journey", label: journey?.title ?? place.journey },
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
              : undefined,
  );
  const changed = () => {
    if (host.changed) host.changed();
    else {
      reload();
      system.reload();
      supports.reload();
      screenList.reload();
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
  // "Valider la liste": the kept screens are numbered, then the Écrans page (KO-708) takes the entry over.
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
      <DesignSidebar data={data} place={place} navigate={navigate} m={m} />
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
      ) : place.page !== "overview" ? (
        <PlaceholderOf place={place} data={data} m={m} />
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
        <Overview data={{ ...data, version }} onOpen={navigate} m={m} />
      )}
    </>
  );
}
