import { bindMessages } from "@koklo/kit";
import {
  type AppWindowProps,
  useKokloPage,
  useModuleHost,
  useShell,
  WindowBreadcrumb,
  type WindowCrumb,
  WindowPane,
  WindowSidebarSection,
} from "@koklo/shell";
import { Button, SkeletonList, useAnnounce, useFormat } from "@koklo/ui";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { MockupScreen, SupportId } from "../../domain/screens.ts";
import { mockupsMessages } from "../../messages.ts";
import type { DrawingRead } from "../../operations/drawings.ts";
import type { MockupRead } from "../../operations/mockup.ts";
import type { ScreensRead } from "../../operations/screens.ts";
import type { KeyedElement } from "../render/layout.ts";
import { useLayoutProbe } from "../render/layout-probe.tsx";
import { AgentBrief, AgentLaunch, DrawingCard, useDrawing, useKokloDraw } from "./agent-tab.tsx";
import { Canvas, type MockupState, type PinSpot, ScreenBar, ScreenPicker } from "./canvas.tsx";
import { CheckCard, type CheckTarget } from "./check-card.tsx";
import { CommentsTab, type CommentThread, useComments } from "./comments-tab.tsx";
import { PANE_WIDTH, ScreenPane, type Tab } from "./pane.tsx";
import { elementName, RetouchTab } from "./retouch-tab.tsx";
import { ReviewActions, ReviewHeader } from "./review-tab.tsx";
import { CENTER, LEAD, TITLE } from "./styles.ts";
import { clientWord, type Messages, stateWord, supportName } from "./words.ts";

/** The app the "open the Design" button opens, on its Écrans page (KO-708). */
const DESIGN_APP = "design";

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "read"; readonly data: ScreensRead };

/** The screens by journey (`mockups.screens`), read again when something changed here or elsewhere. */
function useScreens() {
  const { projectId, call, onChanged, errorOf, version } = useModuleHost();
  const [read, setRead] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    call<ScreensRead>("mockups.screens", {
      projectId,
      ...(version ? { versionId: version } : {}),
    }).then(
      (data) => mine === latest.current && setRead({ kind: "read", data }),
      (error) => {
        if (mine !== latest.current) return;
        const key = errorOf(error)?.key;
        // What was read stays on the screen when a later read fails.
        setRead((before) =>
          before.kind === "read"
            ? before
            : {
                kind:
                  key === "mockups.error.teamOnly" || key === "kit.error.forbidden"
                    ? "forbidden"
                    : "failed",
              },
        );
      },
    );
  }, [call, errorOf, projectId, version]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { read, reload };
}

/**
 * The screen's current mockup (`mockups.mockup`), read when the screen is drawn and again when its revision changes or
 * something changed elsewhere; `none` for a screen not drawn.
 */
function useMockup(screen: MockupScreen | undefined): MockupState {
  const { projectId, call, onChanged } = useModuleHost();
  const id = screen?.mockup ? screen.id : undefined;
  const revision = screen?.mockup?.revision;
  const [state, setState] = useState<{ key: string; read: MockupState }>();
  const key = `${id}@${revision}`;
  const latest = useRef(0);
  const reload = useCallback(() => {
    if (!id) return;
    latest.current += 1;
    const mine = latest.current;
    call<MockupRead>("mockups.mockup", { projectId, screenId: id }).then(
      (read) => {
        if (mine !== latest.current) return;
        setState({
          key,
          read: read.mockup
            ? {
                kind: "read",
                data: read.mockup,
                requests: read.requests ?? [],
                validated: read.validated ?? null,
              }
            : { kind: "none" },
        });
      },
      () => {
        if (mine !== latest.current) return;
        setState((before) =>
          before?.key === key && before.read.kind === "read"
            ? before
            : { key, read: { kind: "failed", retry: reload } },
        );
      },
    );
  }, [call, projectId, id, key]);
  useEffect(() => reload(), [reload]);
  useEffect(() => (id ? onChanged?.(reload) : undefined), [onChanged, reload, id]);
  if (!id) return { kind: "none" };
  return state?.key === key ? state.read : { kind: "loading" };
}

/**
 * Whether the window is too narrow for the pane beside the canvas (a phone, a window pushed aside): the pane's tabs
 * then come under the canvas, and the screens are picked in the screen's bar, the window's sidebar giving way below
 * 620 px (rule "one window, one block"). The window's frame is measured, so the pane moving does not flip it back.
 */
function useNarrow() {
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState({ pane: false, sidebar: false });
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const frame = (element.closest(".ko-shell-window__frame") as HTMLElement | null) ?? element;
    const observer = new ResizeObserver(() => {
      const window = frame.getBoundingClientRect().width;
      const own = element.getBoundingClientRect().width;
      setNarrow((before) => {
        // Beside the canvas, the pane takes its width from the screen's own; under it, the screen has it back.
        const room = before.pane ? own - PANE_WIDTH : own;
        const next = { pane: room < 520, sidebar: window < 620 };
        return next.pane === before.pane && next.sidebar === before.sidebar ? before : next;
      });
    });
    observer.observe(frame);
    if (frame !== element) observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, narrow };
}

/**
 * Up and down in the sidebar (KO-806): on a screen of the sidebar, the arrow keys open the screen above or below, and
 * the focus follows it. The sidebar's entries live in the window's frame, outside the screen, so the keys are heard
 * there; anywhere else (a field, the pane's tabs, the supports) the arrows keep their own meaning.
 */
function useSidebarKeys(
  ref: RefObject<HTMLDivElement | null>,
  screens: readonly MockupScreen[],
  current: string | undefined,
  open: (id: string) => void,
) {
  const moved = useRef(false);
  const state = useRef({ screens, current, open });
  state.current = { screens, current, open };
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const frame =
      (element.closest(".ko-shell-window__frame") as HTMLElement | null) ?? document.body;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (!target?.closest?.(".ko-shell-sidebar__item")) return;
      const { screens: list, current: id, open: go } = state.current;
      const at = list.findIndex((item) => item.id === id);
      const next = list[at + (event.key === "ArrowDown" ? 1 : -1)];
      event.preventDefault();
      if (!next || at === -1) return;
      moved.current = true;
      go(next.id);
    };
    frame.addEventListener("keydown", onKey);
    return () => frame.removeEventListener("keydown", onKey);
  }, [ref]);
  // Once the next screen is open, its entry takes the focus.
  useEffect(() => {
    if (!moved.current || !current) return;
    moved.current = false;
    const frame =
      (ref.current?.closest(".ko-shell-window__frame") as HTMLElement | null) ?? document.body;
    frame.querySelector<HTMLElement>('.ko-shell-sidebar__item[aria-current="page"]')?.focus();
  }, [current, ref]);
}

/** One section per journey in the window's sidebar: its screens in order, each with where it stands. */
function JourneysSidebar({
  data,
  selected,
  onOpen,
  m,
}: {
  data: ScreensRead;
  selected: string | undefined;
  onOpen(id: string): void;
  m: Messages;
}) {
  const client = clientWord(m, data.client);
  return (
    <>
      {data.journeys.map((journey) => (
        <WindowSidebarSection
          key={journey.id ?? "loose"}
          label={journey.title ?? m["mockups.sidebar.loose"]()}
          entries={journey.screens.map((screen) => ({
            id: screen.id,
            label: screen.title,
            count: stateWord(m, screen.state, client),
            current: screen.id === selected,
            onSelect: () => onOpen(screen.id),
          }))}
        />
      ))}
    </>
  );
}

/** A sentence in the middle of the window, and what to do about it. */
function Notice({
  title,
  lead,
  action,
}: {
  title: string;
  lead?: string;
  action?: { label: string; onSelect(): void };
}) {
  return (
    <div style={CENTER}>
      <h1 style={TITLE}>{title}</h1>
      {lead ? <p style={{ ...LEAD, maxInlineSize: 420 }}>{lead}</p> : null}
      {action ? (
        <Button variant="primary" onClick={action.onSelect}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The Mockups window (KO-801, board FinMaquettesADessiner): the journeys of the validated list and their screens in the
 * sidebar, each with where it stands; the screen's bar (id, title, state, the supports kept, "Jouer"); the dotted canvas
 * with the support's frame, its mockup rendered in a sandboxed frame (KO-802) or "Pas encore dessiné"; and the pane with the
 * Agent, Retouche and Avis tabs (filled by KO-804, KO-807 and KO-809). It opens on the first screen to draw, else the
 * first to review; before the list is validated it says so and opens the Design.
 */
export default function MockupsScreen({ params, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(mockupsMessages, locale), [locale]);
  const { openApp } = useShell();
  const { changed, can } = useModuleHost();
  const { read, reload } = useScreens();
  const { ref, narrow } = useNarrow();
  const data = read.kind === "read" ? read.data : undefined;
  const screens: MockupScreen[] = data?.journeys.flatMap((journey) => journey.screens) ?? [];
  const asked = params.screen;
  const selectedId = asked ?? data?.start ?? undefined;
  const screen = screens.find((item) => item.id === selectedId);
  const main = data?.supports[0]?.id ?? "phone";
  const [support, setSupport] = useState<SupportId>();
  const shown: SupportId =
    support && data?.supports.some((item) => item.id === support) ? support : main;
  const [playing, setPlaying] = useState(false);
  const mockup = useMockup(screen);
  // The drawing running on the screen (KO-804), followed live; the sidebar and the chip say "en cours" from the screens.
  const { drawing, reload: reloadDrawing } = useDrawing(screen?.id);
  /** A drawing was launched, relaunched or abandoned: the screens, the chip and the tab read again, here and elsewhere. */
  const drawingChanged = () => {
    reloadDrawing();
    reload();
    changed?.();
  };
  // Koklo draws the screen (KO-805): the call lasts while it draws, so its state is the window's.
  const koklo = useKokloDraw(drawingChanged, m);
  const kokloHere =
    koklo.state.kind === "running" && koklo.state.screen === screen?.id ? koklo.state : null;
  // Until the session Koklo opened is read, the card shows Koklo starting, from when the button was pressed.
  const shownDrawing: DrawingRead | null | undefined =
    drawing ??
    (kokloHere && screen
      ? {
          id: "00000000-0000-4000-8000-000000000000",
          screen: screen.id,
          drawer: "koklo",
          token: null,
          startedBy: null,
          steps: [],
          state: "running",
          startedAt: kokloHere.since,
          endedAt: null,
          lastActivityAt: kokloHere.since,
          silent: false,
          retouch: null,
        }
      : drawing);
  const drawn = useMemo(
    () =>
      mockup.kind === "read"
        ? mockup.data.documents.flatMap((item) =>
            item.state === "drawn" && item.html !== null
              ? [{ support: item.support, html: item.html }]
              : [],
          )
        : [],
    [mockup],
  );
  const widths = Object.fromEntries(
    (data?.supports ?? []).map((item) => [item.id, item.width]),
  ) as Partial<Record<SupportId, number>>;
  const probe = useLayoutProbe(drawn, widths, (id) =>
    m["mockups.probe.title"]({ support: supportName(m, id) }),
  );
  const [targets, setTargets] = useState<readonly CheckTarget[] | null>(null);
  // A line's elements on the support shown, each once.
  const outlines = useMemo(() => {
    const selectors = (targets ?? [])
      .filter((target) => target.support === shown)
      .map((target) => target.selector);
    const seen = new Set<string>();
    return probe.locate(shown, [...new Set(selectors)]).filter((box) => {
      const id = `${box.x},${box.y},${box.width},${box.height}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [targets, shown, probe.locate]);
  const go = (id: string) => navigate(id ? `/screen/${encodeURIComponent(id)}` : "/");
  const open = (id: string) => {
    setPlaying(false);
    go(id);
  };
  // "Jouer" (KO-806): the page's links, from the hidden copy of the support shown, once it is laid out.
  const announce = useAnnounce();
  const links = useMemo(() => {
    // The copy is read again once it has measured a new revision (`layout`).
    if (!playing || probe.layout.kind === "measuring") return [];
    const known = new Set(
      data?.journeys.flatMap((journey) => journey.screens.map((item) => item.id)),
    );
    return probe.links(shown).filter((link) => known.has(link.goto));
  }, [playing, shown, probe.layout, probe.links, data]);
  // The pane's tab, and the element selected on the canvas in the Retouche tab (KO-807), for this screen only.
  const [tab, setTab] = useState<Tab>("agent");
  const [picked, setPicked] = useState<{ screen: string; key: string } | null>(null);
  useEffect(() => {
    if (screen?.id) setTab("agent");
  }, [screen?.id]);
  const selected = picked && picked.screen === screen?.id ? picked.key : null;
  // The elements of each page drawn, read from the hidden copies when the Retouche or Avis tab opens, once laid out.
  const elementsBy = useMemo(() => {
    if ((tab !== "retouch" && tab !== "comments") || probe.layout.kind === "measuring") {
      return new Map<SupportId, KeyedElement[]>();
    }
    return new Map(drawn.map((item) => [item.support, probe.elements(item.support)]));
  }, [tab, probe.layout, probe.elements, drawn]);
  const holding = selected
    ? drawn
        .map((item) => item.support)
        .filter((id) => elementsBy.get(id)?.some((element) => element.key === selected))
    : [];
  const selectedElement = selected
    ? (elementsBy.get(shown)?.find((element) => element.key === selected) ??
      holding.flatMap(
        (id) => elementsBy.get(id)?.filter((element) => element.key === selected) ?? [],
      )[0] ??
      null)
    : null;
  // The client's pinned words (KO-809): the thread chosen (a pin or a thread pressed), else the first open one.
  const comments = useComments(
    screen?.mockup ? screen.id : undefined,
    mockup.kind === "read" ? mockup.data.revision : undefined,
  );
  const [chosen, setChosen] = useState<{ screen: string; id: string } | null>(null);
  const threads = comments.kind === "read" ? comments.data.threads : [];
  const chosenId = chosen && chosen.screen === screen?.id ? chosen.id : null;
  const selectedThread =
    threads.find((thread) => thread.id === chosenId)?.id ??
    threads.find((thread) => thread.current && !thread.resolved)?.id ??
    null;
  const choose = (thread: CommentThread) => {
    if (!screen) return;
    setChosen({ screen: screen.id, id: thread.id });
    if (thread.support !== shown) setSupport(thread.support);
  };
  const pinSpots: PinSpot[] =
    tab === "comments"
      ? threads.flatMap((thread) => {
          if (!thread.current || thread.support !== shown) return [];
          let spot: { x: number; y: number } | null = thread.point;
          if (thread.element) {
            const box = elementsBy.get(shown)?.find((item) => item.key === thread.element)?.box;
            spot = box ? { x: box.x + box.width, y: box.y } : null;
          }
          if (!spot) return [];
          return [
            {
              id: thread.id,
              number: thread.number,
              x: spot.x,
              y: spot.y,
              text: thread.text.length > 60 ? `${thread.text.slice(0, 59)}…` : thread.text,
              resolved: thread.resolved !== null,
              selected: thread.id === chosenId,
            },
          ];
        })
      : [];
  const pinPressed = (id: string) => {
    const thread = threads.find((item) => item.id === id);
    if (!thread || !screen) return;
    setChosen({ screen: screen.id, id });
    // The thread's reply field takes the focus, once it shows under the thread.
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLElement>(`[data-reply="${id}"]`);
      const item = document.querySelector<HTMLElement>(`[data-thread="${id}"]`);
      item?.scrollIntoView?.({ block: "nearest" });
      field?.focus();
    });
  };
  const play = (on: boolean) => {
    setPlaying(on);
    if (on) announce(m["mockups.play.hint"]());
  };
  useSidebarKeys(ref, screens, screen?.id, open);
  const trail: WindowCrumb[] = [
    {
      id: "mockups",
      label: m["mockups.app.title"](),
      // The app's own page: the screen it opens on (the first to draw).
      onSelect: () => open(data?.start ?? ""),
    },
    ...(screen
      ? [{ id: "screen", label: m["mockups.trail.screen"]({ id: screen.id, title: screen.title }) }]
      : []),
  ];
  useKokloPage(
    screen
      ? {
          title: m["mockups.trail.screen"]({ id: screen.id, title: screen.title }),
          subject: { deliverable: "design", page: "mockup", screen: screen.id, support: shown },
        }
      : undefined,
  );
  const head = (
    <>
      <WindowBreadcrumb label={m["mockups.trail.label"]()} items={trail} />
      {data ? <JourneysSidebar data={data} selected={screen?.id} onOpen={open} m={m} /> : null}
    </>
  );
  let body: ReactNode;
  if (read.kind === "loading") {
    body = (
      <div style={{ padding: 32 }}>
        <SkeletonList label={m["mockups.load.loading"]()} />
      </div>
    );
  } else if (read.kind === "failed") {
    body = (
      <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12, padding: 32 }}>
        <span>{m["mockups.load.failed"]()}</span>
        <Button onClick={reload}>{m["mockups.load.retry"]()}</Button>
      </div>
    );
  } else if (read.kind === "forbidden") {
    body = <Notice title={m["mockups.load.forbidden"]()} />;
  } else if (!read.data.listValidated) {
    body = (
      <Notice
        title={m["mockups.noList.title"]()}
        lead={m["mockups.noList.lead"]()}
        action={{
          label: m["mockups.noList.open"](),
          onSelect: () => openApp(DESIGN_APP, "/screens"),
        }}
      />
    );
  } else if (screens.length === 0) {
    body = <Notice title={m["mockups.noScreens.title"]()} />;
  } else if (!screen) {
    const start = read.data.start;
    body = (
      <Notice
        title={m["mockups.unknown.title"]()}
        {...(start
          ? { action: { label: m["mockups.unknown.back"](), onSelect: () => open(start) } }
          : {})}
      />
    );
  } else {
    const client = clientWord(m, read.data.client);
    const pane = (
      <ScreenPane
        key={screen.id}
        screen={screen}
        client={client}
        inline={narrow.pane}
        tab={tab}
        onTab={setTab}
        comments={
          mockup.kind === "read" ? (
            <CommentsTab
              comments={comments}
              requests={mockup.requests}
              revision={mockup.data.revision}
              client={client}
              shown={shown}
              selected={selectedThread}
              onSelect={choose}
              m={m}
            />
          ) : undefined
        }
        retouch={
          mockup.kind === "read" ? (
            <RetouchTab
              screen={screen}
              client={client}
              mockup={mockup.data}
              element={selectedElement}
              holding={holding}
              support={shown}
              koklo={koklo.state}
              onKoklo={(request, element) => {
                koklo.draw(screen.id, { request, element });
                setTab("agent");
              }}
              onSaved={drawingChanged}
              onAsked={() => {
                drawingChanged();
                setTab("agent");
              }}
              m={m}
            />
          ) : undefined
        }
        agent={
          shownDrawing ? (
            <DrawingCard
              drawing={shownDrawing}
              onChanged={drawingChanged}
              onDraw={() => koklo.draw(screen.id)}
              m={m}
            />
          ) : mockup.kind === "read" ? (
            <>
              <ReviewHeader mockup={mockup.data} m={m} />
              <CheckCard
                check={mockup.data.check}
                layout={probe.layout}
                supports={drawn.map((item) => item.support)}
                onTargets={setTargets}
                m={m}
              />
            </>
          ) : (
            <AgentBrief screen={screen} client={client} m={m} />
          )
        }
        footer={
          !shownDrawing && mockup.kind === "read" ? (
            (tab) => (
              <ReviewActions
                screen={screen}
                client={client}
                validated={mockup.validated}
                onSent={drawingChanged}
                onRetouch={() => tab("retouch")}
                m={m}
              />
            )
          ) : !shownDrawing && screen.mockup === null && shownDrawing !== undefined ? (
            <AgentLaunch
              screen={screen}
              onStarted={drawingChanged}
              koklo={koklo.state}
              onDraw={() => koklo.draw(screen.id)}
              m={m}
            />
          ) : undefined
        }
        m={m}
      />
    );
    body = (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          minBlockSize: "100%",
          ...(narrow.pane ? {} : { blockSize: "100%" }),
        }}
      >
        <ScreenBar
          screen={screen}
          client={client}
          supports={read.data.supports.map((item) => item.id)}
          support={shown}
          onSupport={setSupport}
          playing={playing}
          onPlay={play}
          koklo={shownDrawing?.drawer === "koklo"}
          picker={
            narrow.sidebar ? (
              <ScreenPicker data={read.data} selected={screen.id} onOpen={open} m={m} />
            ) : null
          }
          m={m}
        />
        <Canvas
          screen={screen}
          support={shown}
          width={read.data.supports.find((item) => item.id === shown)?.width}
          mockup={mockup}
          drawing={Boolean(shownDrawing)}
          koklo={shownDrawing?.drawer === "koklo"}
          inline={narrow.pane}
          outlines={playing ? [] : outlines}
          play={playing ? { links, onGo: go } : null}
          select={
            tab === "retouch" && !playing && !shownDrawing && can("design.write")
              ? {
                  elements: elementsBy.get(shown) ?? [],
                  selected,
                  onSelect: (key) => setPicked({ screen: screen.id, key }),
                  nameOf: (element) => elementName(m, element),
                }
              : null
          }
          pins={
            tab === "comments" && !playing && !shownDrawing
              ? { spots: pinSpots, onPin: pinPressed }
              : null
          }
          m={m}
        />
        {probe.probes}
        {narrow.pane ? pane : <WindowPane width={PANE_WIDTH}>{pane}</WindowPane>}
      </div>
    );
  }
  return (
    <>
      {head}
      <div ref={ref} style={{ blockSize: "100%" }}>
        {body}
      </div>
    </>
  );
}
