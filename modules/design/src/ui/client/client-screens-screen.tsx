import { type AppWindowProps, useKokloPage, useModuleHost, WindowBreadcrumb } from "@koklo/shell";
import { Button, Icon, SkeletonList, useFormat } from "@koklo/ui";
import { type CSSProperties, useEffect, useId, useMemo, useRef } from "react";
import { CLIENT_SCREENS, clientScreenPath } from "../../domain/address.ts";
import type { SupportId } from "../../domain/spec.ts";
import { ClientScreenPage } from "./client-screen-page.tsx";
import { CLIENT_SCREEN_LOOKS, type Messages, messagesFor, opensForClient } from "./parts.ts";
import {
  type ClientScreenRow,
  type ClientScreensRead,
  useClientScreens,
} from "./use-client-screens.ts";

// The layout of her other pages ("La charte", her functional spec); a module ships no stylesheet.
const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 21,
  minBlockSize: "100%",
  maxInlineSize: 1040,
  padding: "37px clamp(16px, 4cqi, 40px) 24px",
  containerType: "inline-size",
};
const H1: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
  lineHeight: 1.2,
};
const H2: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600, lineHeight: "25px" };
const LEAD: CSSProperties = { margin: 0, fontSize: 15, color: "var(--ko-muted)" };
const MUTED: CSSProperties = { margin: 0, color: "var(--ko-muted)" };
const BOX: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 14,
  overflow: "hidden",
};
const ROW: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  columnGap: 12,
  rowGap: 2,
  inlineSize: "100%",
  minBlockSize: 39,
  padding: "8px 20px 8px 18px",
  fontSize: 15,
  textAlign: "start",
};
/** A row she may open: the whole line is the button. */
const OPENS: CSSProperties = {
  ...ROW,
  border: 0,
  background: "transparent",
  color: "inherit",
  font: "inherit",
  fontSize: 15,
  // The board's lines that open are a pixel taller, the chevron's; the words stay where the others' are.
  minBlockSize: 40,
  paddingBlock: "8px 9px",
  cursor: "pointer",
  // The box clips what overflows: the focus ring is drawn inside the line.
  outlineOffset: -3,
};
/** Each line ends with a rule; the box's own border closes the last one. */
const LINE: CSSProperties = { borderBlockEnd: "1px solid var(--ko-border)", marginBlockEnd: -1 };
const WHAT: CSSProperties = { flex: "1 1 220px", minInlineSize: 0, lineHeight: 1.4 };
/** The board's column: the state, then the chevron; in a narrow window both go under the screen's words. */
const END: CSSProperties = {
  flex: "0 0 188px",
  display: "flex",
  alignItems: "center",
  gap: 12,
};
const STATE: CSSProperties = { flex: 1, fontSize: 14, fontWeight: 600, whiteSpace: "nowrap" };
const CHEVRON: CSSProperties = { flex: "0 0 20px", display: "flex", justifyContent: "flex-end" };
/** `sur téléphone et sur ordinateur`: the supports she validates each screen on, joined the French way. */
function validatesOnWords(m: Messages, supports: readonly SupportId[]): string | undefined {
  const names = supports.map((id) =>
    m["design.clientScreens.on"]({
      support:
        m[
          (
            {
              phone: "design.support.phoneLower",
              desktop: "design.support.desktopLower",
              tablet: "design.support.tabletLower",
            } as const
          )[id]
        ](),
    }),
  );
  if (names.length === 0) return undefined;
  if (names.length === 1) return names[0];
  return m["design.support.and"]({
    first: names.slice(0, -1).join(", "),
    second: names.at(-1) ?? "",
  });
}

/** `3 écrans validés sur 14 · 1 attend votre avis. Chaque écran se valide sur téléphone et sur ordinateur.` */
export function clientScreensLine(m: Messages, read: ClientScreensRead): string {
  const { total, validated, toValidate } = read.counts;
  const counts = [
    m["design.clientScreens.validated"]({ validated, total }),
    ...(toValidate > 0 ? [m["design.clientScreens.waiting"]({ count: toValidate })] : []),
  ].join(" · ");
  const supports = validatesOnWords(m, read.validatesOn);
  return supports
    ? `${counts}. ${m["design.clientScreens.validatesOn"]({ supports })}`
    : `${counts}.`;
}

function ScreenLine({
  screen,
  onOpen,
  m,
}: {
  screen: ClientScreenRow;
  onOpen(id: string): void;
  m: Messages;
}) {
  const look = CLIENT_SCREEN_LOOKS[screen.state];
  const content = (
    <>
      <span style={WHAT}>
        <strong style={{ fontWeight: 600 }}>{screen.title}</strong>
        {screen.purpose ? (
          <span style={{ ...MUTED, fontSize: 14 }}>
            {" · "}
            {screen.purpose}
          </span>
        ) : null}
      </span>
      <span style={END}>
        <span style={{ ...STATE, color: look.color }}>{m[look.label]()}</span>
        <span style={CHEVRON} aria-hidden="true">
          {opensForClient(screen.state) ? (
            <Icon name="chevron_right" size={20} directional style={{ color: "var(--ko-muted)" }} />
          ) : null}
        </span>
      </span>
    </>
  );
  return (
    <li style={LINE}>
      {opensForClient(screen.state) ? (
        <button type="button" style={OPENS} onClick={() => onOpen(screen.id)}>
          {content}
        </button>
      ) : (
        <div style={ROW}>{content}</div>
      )}
    </li>
  );
}

function Journey({
  title,
  screens,
  onOpen,
  m,
}: {
  title: string;
  screens: readonly ClientScreenRow[];
  onOpen(id: string): void;
  m: Messages;
}) {
  const id = useId();
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 9 }} aria-labelledby={id}>
      <h2 id={id} style={H2}>
        {title}
      </h2>
      <ul style={BOX} aria-label={m["design.clientScreens.journey"]({ journey: title })}>
        {screens.map((screen) => (
          <ScreenLine key={screen.id} screen={screen} onOpen={onOpen} m={m} />
        ))}
      </ul>
    </section>
  );
}

/** `Les écrans` (board FinMarieEcrans): the line, then one card per journey with its screens. */
export function ClientScreensPage({
  read,
  onOpen,
  m,
}: {
  read: ClientScreensRead;
  onOpen(id: string): void;
  m: Messages;
}) {
  return (
    <div style={PAGE}>
      <div style={{ display: "grid", gap: 5 }}>
        <h1 style={H1}>{m["design.clientScreens.title"]()}</h1>
        <p style={LEAD}>{clientScreensLine(m, read)}</p>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 19 }}>
        {read.journeys.map((journey) => (
          <Journey
            key={journey.id ?? ""}
            title={journey.id === null ? m["design.clientScreens.noJourney"]() : journey.title}
            screens={journey.screens}
            onOpen={onOpen}
            m={m}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * `Votre projet › Les écrans` (KO-710, board FinMarieEcrans), read with `design.clientScreens`, and one screen she opens
 * on its mockup to validate it or ask for a change (KO-808, board FinMarieEcran, read with `mockups.clientScreen`). Before the team validated the list, the page says so (the sidebar shows no entry then).
 */
export default function ClientScreensScreen({ navigate, params }: AppWindowProps) {
  const format = useFormat();
  const m = useMemo(() => messagesFor(format.locale), [format.locale]);
  const host = useModuleHost();
  const { load, reload } = useClientScreens();
  const screenId = params.screen ? decodeURIComponent(params.screen) : undefined;
  // Coming back to the window reads them again, quietly: the team may have sent a screen meanwhile.
  const first = useRef(true);
  useEffect(() => {
    if (first.current && load.phase === "ready") void reload(true);
    first.current = false;
  }, [load.phase, reload]);
  const read = load.phase === "ready" && load.read.shared ? load.read : undefined;
  const screen = read?.journeys
    .flatMap((journey) => journey.screens)
    .find((s) => s.id === screenId);
  useKokloPage(
    read
      ? {
          title: screen?.title ?? m["design.clientScreens.title"](),
          subject: { deliverable: "design", page: screen ? `screen:${screen.id}` : "screens" },
        }
      : undefined,
  );
  const breadcrumb = (
    <WindowBreadcrumb
      label={m["design.client.trail"]()}
      items={[
        { id: "project", label: m["design.client.project"](), onSelect: () => navigate("/") },
        screenId
          ? {
              id: "screens",
              label: m["design.clientScreens.title"](),
              onSelect: () => navigate(CLIENT_SCREENS),
            }
          : { id: "screens", label: m["design.clientScreens.title"]() },
        ...(screenId && screen ? [{ id: "screen", label: screen.title }] : []),
      ]}
    />
  );
  if (load.phase === "loading") {
    return (
      <>
        {breadcrumb}
        <div style={PAGE}>
          <SkeletonList label={m["design.clientScreens.loading"]()} />
        </div>
      </>
    );
  }
  if (load.phase === "failed") {
    return (
      <>
        {breadcrumb}
        <div style={PAGE}>
          <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>{m["design.clientScreens.loadFailed"]()}</span>
            <Button size="sm" onClick={() => void reload()}>
              {m["design.client.retry"]()}
            </Button>
          </div>
        </div>
      </>
    );
  }
  if (!read) {
    return (
      <>
        {breadcrumb}
        <div style={PAGE}>
          <p style={MUTED}>{m["design.clientScreens.empty"]()}</p>
        </div>
      </>
    );
  }
  return (
    <>
      {breadcrumb}
      {screenId ? (
        <div style={PAGE}>
          <ClientScreenPage
            key={screenId}
            screenId={screenId}
            onBack={() => navigate(CLIENT_SCREENS)}
            onAnswered={() => {
              void reload(true);
              host.changed?.();
            }}
            m={m}
          />
        </div>
      ) : (
        <ClientScreensPage read={read} onOpen={(id) => navigate(clientScreenPath(id))} m={m} />
      )}
    </>
  );
}
