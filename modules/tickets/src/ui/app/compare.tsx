import type { bindMessages } from "@koklo/kit";
import { readOf, useModuleHost } from "@koklo/shell";
import {
  Button,
  FRAME_SANDBOX,
  frameDocument,
  Icon,
  IconButton,
  Segmented,
  SkeletonList,
  useFormat,
  useFrameFonts,
} from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import type { Support } from "../../domain/screen.ts";
import type { ticketsMessages } from "../../messages.ts";
import type { ScreenCheckRead } from "../../operations/screen.ts";
import { ALERT, H1, LEAD } from "./styles.ts";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: ScreenCheckRead };

/** `tickets.screenCheck` with the captures, read again when something changed (a new push, the fix asked). */
function useScreenCheck(key: string) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<ScreenCheckRead>("tickets.screenCheck", { projectId, ticket: key, captures: true }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      () =>
        mine === latest.current &&
        setState((before) => (before.kind === "read" ? before : { kind: "failed" })),
    );
  }, [read, projectId, key]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

/** The width an element is drawn at, followed as the window is resized. */
function useWidth<Element extends HTMLElement>() {
  const ref = useRef<Element>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const SUPPORT_LABELS = {
  desktop: "tickets.compare.desktop",
  phone: "tickets.compare.phone",
  tablet: "tickets.compare.tablet",
} as const satisfies Record<Support, keyof Messages>;

type Mode = "side" | "overlay";
type Entry = ScreenCheckRead["supports"][number];

const HEAD_ROW: CSSProperties = { display: "flex", alignItems: "center", gap: 14 };
const TOOLS: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 14,
  marginInlineStart: "auto",
};
const COLUMNS: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "flex-start",
  gap: 17,
  marginBlockStart: 2,
};
const COLUMN: CSSProperties = {
  flex: "1 1 320px",
  minInlineSize: 0,
  display: "flex",
  flexDirection: "column",
  gap: 10,
};
const LABEL: CSSProperties = {
  margin: 0,
  fontSize: 14,
  lineHeight: "19px",
  color: "var(--ko-muted)",
};
const FRAME: CSSProperties = {
  position: "relative",
  boxSizing: "border-box",
  overflow: "hidden",
  border: "1px solid var(--ko-border)",
  borderRadius: 14,
  background: "#ffffff",
};
const EMPTY: CSSProperties = {
  ...FRAME,
  display: "grid",
  placeItems: "center",
  padding: 24,
  background: "var(--ko-sunken)",
  fontSize: 14,
  color: "var(--ko-muted)",
  textAlign: "center",
};
const PILL: CSSProperties = {
  position: "absolute",
  transform: "translate(calc(-100% - 10px), -50%)",
  padding: "1px 7px",
  borderRadius: 999,
  background: "var(--ko-red-bg)",
  color: "var(--ko-danger-text)",
  fontSize: 12,
  fontWeight: 600,
  lineHeight: "18px",
  whiteSpace: "nowrap",
};
const BANNER: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 14,
  minBlockSize: 68,
  boxSizing: "border-box",
  padding: "10px 14px 10px 18px",
  borderRadius: 16,
  background: "var(--ko-amber-bg)",
};

/** The mockup laid out at its support's width, scaled into the frame, in the shared sandbox's rules (KO-802). */
function MockupLayer({
  mockup,
  scale,
  height,
  label,
}: {
  mockup: NonNullable<Entry["mockup"]>;
  scale: number;
  height: number;
  label: string;
}) {
  const faces = useFrameFonts(mockup.html);
  if (faces === undefined || scale <= 0) return null;
  return (
    <iframe
      title={label}
      sandbox={FRAME_SANDBOX}
      srcDoc={frameDocument(mockup.html, faces)}
      referrerPolicy="no-referrer"
      tabIndex={-1}
      style={{
        display: "block",
        position: "absolute",
        insetBlockStart: 0,
        insetInlineStart: 0,
        inlineSize: mockup.width,
        blockSize: height,
        border: 0,
        colorScheme: "light",
        transform: `scale(${scale})`,
        transformOrigin: "0 0",
        pointerEvents: "none",
      }}
    />
  );
}

/** The built page's capture, scaled like the mockup, its top kept. */
function CaptureLayer({
  src,
  width,
  scale,
  label,
  opacity = 1,
}: {
  src: string;
  width: number;
  scale: number;
  label: string;
  opacity?: number;
}) {
  return (
    <img
      src={src}
      alt={label}
      style={{
        display: "block",
        position: "absolute",
        insetBlockStart: 0,
        insetInlineStart: 0,
        inlineSize: width * scale,
        blockSize: "auto",
        opacity,
      }}
    />
  );
}

/** `6 px` beside each element drifting beyond the limit, where the built page draws it. */
function DriftMarks({
  built,
  scale,
  m,
}: {
  built: NonNullable<Entry["built"]>;
  scale: number;
  m: Messages;
}) {
  return (
    <>
      {built.drifts.map((drift) =>
        drift.box ? (
          <span
            key={drift.key}
            data-drift={drift.key}
            style={{
              ...PILL,
              insetInlineStart: drift.box.x * scale,
              insetBlockStart: (drift.box.y + drift.box.height / 2) * scale,
            }}
          >
            {m["tickets.compare.drift"]({ pixels: drift.pixels })}
          </span>
        ) : null,
      )}
    </>
  );
}

/** What stands above the validated screen: who validated it and when. */
function validatedLabel(m: Messages, format: ReturnType<typeof useFormat>, data: ScreenCheckRead) {
  const validated = data.screen?.validated;
  if (!validated) return m["tickets.compare.notValidated"]();
  const date = format.date(validated.at, { day: "numeric", month: "short" });
  const name = validated.by?.split(" ")[0];
  return name
    ? m["tickets.compare.validated"]({ name, date })
    : m["tickets.compare.validatedNoName"]({ date });
}

/** Side by side: the validated screen on the left, the built one on the right, framed red when it drifts. */
function SideBySide({ data, entry, m }: { data: ScreenCheckRead; entry: Entry; m: Messages }) {
  const format = useFormat();
  const [ref, width] = useWidth<HTMLDivElement>();
  const built = entry.built;
  const pageWidth = entry.mockup?.width ?? built?.width ?? 1280;
  const pageHeight = built?.height ?? Math.round(pageWidth * 0.625);
  // Inside the 1 px border.
  const scale = width > 0 ? (width - 2) / pageWidth : 0;
  const height = Math.round(pageHeight * scale) + 2;
  const support = m[SUPPORT_LABELS[entry.support]]();
  const number = data.pullRequest?.number;
  return (
    <div style={COLUMNS}>
      <div style={COLUMN}>
        <p style={LABEL}>{validatedLabel(m, format, data)}</p>
        <div ref={ref} data-side="validated" style={{ ...FRAME, blockSize: height }}>
          {entry.mockup ? (
            <MockupLayer
              mockup={entry.mockup}
              scale={scale}
              height={pageHeight}
              label={m["tickets.compare.mockup"]({ support })}
            />
          ) : null}
        </div>
      </div>
      <div style={COLUMN}>
        <p style={LABEL}>
          {number === undefined
            ? m["tickets.compare.builtNoPull"]()
            : m["tickets.compare.built"]({ number })}
        </p>
        {built ? (
          <div
            data-side="built"
            data-passed={built.passed}
            style={{
              ...FRAME,
              blockSize: height,
              ...(built.passed ? {} : { borderColor: "var(--ko-danger)" }),
            }}
          >
            {built.capture ? (
              <CaptureLayer
                src={built.capture}
                width={built.width}
                scale={scale}
                label={m["tickets.compare.capture"]({ support })}
              />
            ) : (
              <p style={{ ...LABEL, padding: 16 }}>{m["tickets.compare.noCapture"]()}</p>
            )}
            <DriftMarks built={built} scale={scale} m={m} />
          </div>
        ) : (
          <div style={{ ...EMPTY, blockSize: height }}>{m["tickets.compare.notPushed"]()}</div>
        )}
      </div>
    </div>
  );
}

/** Overlaid: the capture over the mockup, the slider saying how much of the built screen shows. */
function Overlaid({ entry, m }: { entry: Entry; m: Messages }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [share, setShare] = useState(50);
  const built = entry.built;
  const pageWidth = entry.mockup?.width ?? built?.width ?? 1280;
  const pageHeight = built?.height ?? Math.round(pageWidth * 0.625);
  const scale = width > 0 ? (width - 2) / pageWidth : 0;
  const support = m[SUPPORT_LABELS[entry.support]]();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBlockStart: 2 }}>
      <div
        ref={ref}
        data-side="overlay"
        style={{
          ...FRAME,
          inlineSize: "100%",
          maxInlineSize: entry.support === "phone" ? 420 : undefined,
          blockSize: Math.round(pageHeight * scale) + 2,
          ...(built && !built.passed ? { borderColor: "var(--ko-danger)" } : {}),
        }}
      >
        {entry.mockup ? (
          <MockupLayer
            mockup={entry.mockup}
            scale={scale}
            height={pageHeight}
            label={m["tickets.compare.mockup"]({ support })}
          />
        ) : null}
        {built?.capture ? (
          <CaptureLayer
            src={built.capture}
            width={built.width}
            scale={scale}
            opacity={share / 100}
            label={m["tickets.compare.capture"]({ support })}
          />
        ) : null}
        {built ? <DriftMarks built={built} scale={scale} m={m} /> : null}
      </div>
      {built ? (
        <label style={{ display: "flex", alignItems: "center", gap: 12, ...LABEL }}>
          {m["tickets.compare.slider"]()}
          <input
            type="range"
            min={0}
            max={100}
            value={share}
            onChange={(event) => setShare(Number(event.currentTarget.value))}
            style={{ flex: "0 1 280px" }}
          />
        </label>
      ) : (
        <p style={LABEL}>{m["tickets.compare.notPushed"]()}</p>
      )}
    </div>
  );
}

/** The banner of a drifting screen: what drifts, the limit, and `Demander la correction à l’agent`. */
function Banner({
  ticket,
  built,
  canManage,
  m,
}: {
  ticket: string;
  built: NonNullable<Entry["built"]>;
  canManage: boolean;
  m: Messages;
}) {
  const host = useModuleHost();
  const [asking, setAsking] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const banner = built.banner;
  if (!banner) return null;
  const asked = built.fixRequested || asking === "done";
  const ask = () => {
    setAsking("busy");
    host.call("tickets.requestFix", { projectId: host.projectId, ticket }).then(
      () => setAsking("done"),
      () => setAsking("failed"),
    );
  };
  return (
    <div role="status" style={BANNER}>
      <Icon
        name="difference"
        size={22}
        style={{ flex: "none", color: "var(--ko-amber-text)", alignSelf: "center" }}
      />
      <div style={{ flex: "1 1 300px", minInlineSize: 0 }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 600, lineHeight: "20px" }}>
          {banner.title}
        </p>
        <p style={{ margin: 0, fontSize: 14, lineHeight: "20px", color: "var(--ko-muted)" }}>
          {asking === "failed" ? m["tickets.compare.fixFailed"]() : banner.lead}
        </p>
      </div>
      {canManage ? (
        <Button
          variant="primary"
          disabled={asked || asking === "busy"}
          onClick={ask}
          style={{ flex: "none" }}
        >
          {asked ? m["tickets.compare.fixRequested"]() : m["tickets.compare.requestFix"]()}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The comparison page (KO-908, board FinTicketsComparer): `Comparer avec l’écran validé`, the ticket, its screen and
 * its pull request; `Côte à côte` or `Superposé`, on each validated support; the mockup Marie validated beside the
 * built page's capture (framed red when it drifts, each drifting element marked with its drift), or the capture laid
 * over the mockup with a slider; the banner that says what drifts and asks the fix of the agent.
 */
export function ComparePage({
  ticket,
  onBack,
  onSprint,
  m,
}: {
  ticket: string;
  onBack(): void;
  onSprint(sprint: number): void;
  m: Messages;
}) {
  const { state, reload } = useScreenCheck(ticket);
  const [mode, setMode] = useState<Mode>("side");
  const [asked, setAsked] = useState<Support | null>(null);
  const sprint = state.kind === "read" ? state.data.sprint : null;
  useEffect(() => {
    if (sprint !== null) onSprint(sprint);
  }, [sprint, onSprint]);
  const back = (
    <IconButton
      icon="chevron_left"
      directional
      variant="outline"
      label={m["tickets.ticket.back"]()}
      onClick={onBack}
    />
  );
  const title = <h1 style={H1}>{m["tickets.compare.title"]()}</h1>;
  if (state.kind !== "read") {
    return (
      <>
        <div style={HEAD_ROW}>
          {back}
          {title}
        </div>
        {state.kind === "loading" ? (
          <SkeletonList label={m["tickets.load.loading"]()} rows={4} />
        ) : (
          <div role="alert" style={ALERT}>
            <span>{m["tickets.compare.failed"]()}</span>
            <Button onClick={reload}>{m["tickets.load.retry"]()}</Button>
          </div>
        )}
      </>
    );
  }
  const data = state.data;
  const screen = data.screen;
  const supports = data.supports;
  // The first support that drifts, else the first validated one.
  const shown =
    supports.find((entry) => entry.support === asked) ??
    supports.find((entry) => entry.built && !entry.built.passed) ??
    supports[0];
  const lead = screen
    ? data.pullRequest
      ? m["tickets.compare.lead"]({
          key: data.key,
          screen: screen.id,
          title: screen.title ?? "",
          number: data.pullRequest.number,
        })
      : m["tickets.compare.leadNoPull"]({
          key: data.key,
          screen: screen.id,
          title: screen.title ?? "",
        })
    : data.key;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ ...HEAD_ROW, flexWrap: "wrap" }}>
        {back}
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minInlineSize: 0 }}>
          {title}
          <p style={LEAD}>{lead}</p>
        </div>
        {screen && shown ? (
          <div style={TOOLS}>
            <Segmented
              className="ko-segmented--spaced"
              label={m["tickets.compare.modes"]()}
              value={mode}
              onValueChange={(value) => setMode(value === "overlay" ? "overlay" : "side")}
              options={[
                { value: "side", label: m["tickets.compare.sideBySide"]() },
                { value: "overlay", label: m["tickets.compare.overlay"]() },
              ]}
            />
            {supports.length > 1 ? (
              <Segmented
                className="ko-segmented--spaced"
                label={m["tickets.compare.supports"]()}
                value={shown.support}
                onValueChange={(value) => setAsked(value as Support)}
                options={supports.map((entry) => ({
                  value: entry.support,
                  label: m[SUPPORT_LABELS[entry.support]](),
                }))}
              />
            ) : null}
          </div>
        ) : null}
      </div>
      {!screen || !shown ? (
        <p style={LEAD}>{data.check.detail}</p>
      ) : (
        <>
          {mode === "side" ? (
            <SideBySide key={shown.support} data={data} entry={shown} m={m} />
          ) : (
            <Overlaid key={shown.support} entry={shown} m={m} />
          )}
          {shown.built?.stale ? (
            <p style={{ ...LEAD, color: "var(--ko-amber-text)" }}>{m["tickets.compare.stale"]()}</p>
          ) : null}
          {shown.built && !shown.built.passed ? (
            <Banner
              key={`${shown.support}-${shown.built.pushedAt}`}
              ticket={data.key}
              built={shown.built}
              canManage={data.canManage}
              m={m}
            />
          ) : shown.built ? (
            <p style={LEAD}>
              {m["tickets.compare.passed"]({ limit: screen.limit, drift: shown.built.drift })}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
