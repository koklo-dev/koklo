import { useModuleHost } from "@koklo/shell";
import {
  Button,
  frameGeometry,
  Icon,
  IconButton,
  MockupFrame,
  type MockupSupport,
  SkeletonList,
  useAnnounce,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import {
  type ClientWordsRead,
  useClientWords,
  type WordPlace,
  WordsLayer,
  WordsList,
} from "./client-screen-words.tsx";
import { ChangeDialog } from "./client-system-screen.tsx";
import type { Messages } from "./parts.ts";

/**
 * What `mockups.clientScreen` gives (KO-808): the Mockups module's client read of a screen sent to her, called by its
 * id, so the Design does not depend on the module (the page says the screen is not ready when the read is refused).
 */
export interface ClientScreenRead {
  readonly screen: {
    readonly id: string;
    readonly title: string;
    readonly purpose: string;
    readonly state: "to_validate" | "validated";
  };
  readonly revision: number;
  readonly address: string | null;
  readonly documents: readonly {
    readonly support: MockupSupport;
    readonly state: "drawn" | "tooLarge";
    readonly html: string | null;
  }[];
  readonly validated: {
    readonly at: string;
    readonly supports: readonly MockupSupport[];
    readonly by: string | null;
    readonly mine: boolean;
  } | null;
  readonly canAnswer: boolean;
  readonly agency: { readonly name: string; readonly elide: "yes" | "no" };
}

type Load =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | { readonly phase: "missing" }
  | { readonly phase: "ready"; readonly read: ClientScreenRead };

/** The refusals that mean the screen is not hers to see yet (not sent, not drawn): the page says so, no retry. */
const NOT_READY = new Set(["mockups.error.notReady", "mockups.error.notDrawn"]);

/** Her screen, read with `mockups.clientScreen`; `reload` reads it again (quietly keeps what is shown). */
export function useClientScreen(screenId: string): {
  load: Load;
  reload(quiet?: boolean): Promise<void>;
} {
  const { projectId, call, errorOf } = useModuleHost();
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const latest = useRef(0);
  const reload = useCallback(
    (quiet = false) => {
      latest.current += 1;
      const mine = latest.current;
      if (!quiet) setLoad({ phase: "loading" });
      return call<ClientScreenRead>("mockups.clientScreen", { projectId, screenId }).then(
        (read) => {
          if (mine === latest.current) setLoad({ phase: "ready", read });
        },
        (error: unknown) => {
          if (mine !== latest.current) return;
          const key = errorOf(error)?.key ?? "";
          if (NOT_READY.has(key)) setLoad({ phase: "missing" });
          else if (!quiet) setLoad({ phase: "failed" });
        },
      );
    },
    [call, errorOf, projectId, screenId],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  return { load, reload };
}

const H1: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
  lineHeight: 1.2,
};
const LEAD: CSSProperties = { margin: 0, fontSize: 15, color: "var(--ko-muted)" };
const ROW: CSSProperties = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8 };
/** A button that wraps its words rather than leave a narrow window (phone width). */
const FITS: CSSProperties = {
  maxInlineSize: "100%",
  blockSize: "auto",
  minBlockSize: "var(--ko-control-md)",
  paddingBlock: 8,
  lineHeight: 1.25,
  whiteSpace: "normal",
  textAlign: "start",
};
/** A line that says where her answer stands (board FinMarieEcranValide): an icon, then the words, muted. */
const SAID: CSSProperties = {
  ...ROW,
  flexWrap: "nowrap",
  alignItems: "flex-start",
  gap: 10,
  margin: "18px 0 0",
  fontSize: 15,
  lineHeight: "20px",
  color: "var(--ko-muted)",
};
const BACK: CSSProperties = {
  flex: "none",
  inlineSize: 40,
  blockSize: 40,
  borderRadius: 20,
};

/**
 * The frames' sizes on her page (boards FinMarieEcran, FinMarieEcranValide): the phone 402 px tall, the computer's browser
 * 539 px wide, 28 px apart, side by side; smaller in a narrower window, one under the other on a phone.
 */
const PHONE_HEIGHT = 402;
const DESKTOP_WIDTH = 539;
const GAP = 28;
/** Below this width the supports stack (a phone, a window pushed aside). */
const STACK_BELOW = 560;

/** The size a support's frame is drawn at for a "size" `unit` (1 on the board); tablets stand as tall as a phone. */
function frameBox(support: MockupSupport, unit: number) {
  const geometry = frameGeometry(support);
  const scale =
    support === "desktop"
      ? (DESKTOP_WIDTH * unit) / geometry.width
      : (PHONE_HEIGHT * unit) / geometry.height;
  return {
    geometry,
    scale,
    width: Math.round(geometry.width * scale),
    height: Math.round(geometry.height * scale),
  };
}

/**
 * The unit that fits the supports side by side in `width`, at most the board's. Stacked (a phone), each support fits the
 * width on its own: the phone keeps its board size while the computer shrinks to the page (KO-811; the computer's unit
 * used to shrink the phone with it).
 */
function unitFor(
  supports: readonly MockupSupport[],
  width: number,
  stacked: MockupSupport | false,
): number {
  if (stacked) return Math.min(1, width / frameBox(stacked, 1).width);
  const natural = supports.reduce((sum, support) => sum + frameBox(support, 1).width, 0);
  const room = width - GAP * Math.max(0, supports.length - 1);
  return Math.max(0.2, Math.min(1, room / natural));
}

/** The content's width, followed as the window resizes. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>();
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

const SUPPORT_ON = {
  phone: "design.clientScreen.onPhone",
  desktop: "design.clientScreen.onDesktop",
  tablet: "design.clientScreen.onTablet",
} as const satisfies Record<MockupSupport, keyof Messages>;

const SUPPORT_LOWER = {
  phone: "design.support.phoneLower",
  desktop: "design.support.desktopLower",
  tablet: "design.support.tabletLower",
} as const satisfies Record<MockupSupport, keyof Messages>;

/** `ordinateur et téléphone`: the supports she validated on, the computer first, as board FinMarieEcranValide says it. */
export function validatedOnWords(m: Messages, supports: readonly MockupSupport[]): string {
  const names = [...supports].reverse().map((id) => m[SUPPORT_LOWER[id]]());
  if (names.length <= 1) return names[0] ?? "";
  return m["design.support.and"]({
    first: names.slice(0, -1).join(", "),
    second: names.at(-1) ?? "",
  });
}

/** What her answer came to, said under the supports. */
type Said =
  | { readonly kind: "busy" }
  | { readonly kind: "failed"; readonly text: string }
  | { readonly kind: "asked" }
  | null;

/**
 * A screen sent to her (KO-808, boards FinMarieEcran, FinMarieEcranValide, FinMarieEcranSombre): the back button, its
 * title and purpose, "Sur téléphone" and "Sur ordinateur" side by side, each support's mockup in its frame (sandboxed,
 * as the team sees it), then "Valider l'écran", "Demander un changement" and the sentence that says she may leave a word
 * on a spot: touching the mockup opens "Votre mot" there, and her words stay as numbered pins, listed under the page
 * with the team's answers (KO-809). On a phone the supports stack. Once validated: the day and the supports, no button.
 * A change she asked for sends the screen back to the team: the page says so.
 */
export function ClientScreenView({
  read,
  onBack,
  onValidate,
  onRequestChange,
  said,
  words = null,
  onPin,
  m,
}: {
  read: ClientScreenRead;
  onBack(): void;
  onValidate(): void;
  onRequestChange(): void;
  said: Said;
  /** Her pinned words and the team's answers (KO-809); null while they are read. */
  words?: ClientWordsRead | null;
  /** Sends a word she pinned on a support (KO-809). */
  onPin?(support: MockupSupport, place: WordPlace, text: string): Promise<void>;
  m: Messages;
}) {
  const format = useFormat();
  const { ref, width } = useWidth();
  const documents = read.documents;
  const supports = documents.map((document) => document.support);
  const stacked = width !== undefined && width < STACK_BELOW;
  const unit = (support: MockupSupport) =>
    unitFor(supports, width ?? 1100, stacked ? support : false);
  const busy = said?.kind === "busy";
  const { validated } = read;
  const day = (at: string) => format.date(at, { day: "numeric", month: "short" });
  return (
    <div ref={ref} style={{ display: "flex", flexDirection: "column", gap: 0, minInlineSize: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <IconButton
          icon="chevron_left"
          directional
          variant="outline"
          label={m["design.clientScreen.back"]()}
          onClick={onBack}
          style={BACK}
        />
        <div style={{ display: "grid", gap: 5, minInlineSize: 0 }}>
          <h1 tabIndex={-1} style={{ ...H1, outline: "none" }}>
            {read.screen.title}
          </h1>
          {read.screen.purpose ? <p style={LEAD}>{read.screen.purpose}</p> : null}
        </div>
      </div>
      <ul
        aria-label={m["design.clientScreen.supports"]()}
        style={{
          display: "flex",
          flexDirection: stacked ? "column" : "row",
          alignItems: "flex-start",
          gap: stacked ? 24 : GAP,
          margin: "17px 0 0",
          padding: 0,
          listStyle: "none",
        }}
      >
        {documents.map((document) => {
          const box = frameBox(document.support, unit(document.support));
          const label = m[SUPPORT_ON[document.support]]();
          return (
            <li
              key={document.support}
              data-support={document.support}
              style={{ display: "flex", flexDirection: "column", gap: 9, inlineSize: box.width }}
            >
              <span
                style={{
                  ...LEAD,
                  fontSize: 14,
                  textAlign: stacked ? "start" : "center",
                  lineHeight: "20px",
                  // The board centres the computer's word a little right of its frame's middle.
                  paddingInlineStart: stacked || document.support !== "desktop" ? 0 : 4,
                }}
              >
                {label}
              </span>
              {document.html === null ? (
                <div
                  style={{
                    display: "grid",
                    placeItems: "center",
                    inlineSize: box.width,
                    blockSize: box.height,
                    padding: 16,
                    boxSizing: "border-box",
                    border: "2px dashed var(--ko-border-strong)",
                    borderRadius: 18,
                    textAlign: "center",
                  }}
                >
                  <span style={LEAD}>{m["design.clientScreen.tooLarge"]()}</span>
                </div>
              ) : (
                <div style={{ position: "relative", inlineSize: box.width, blockSize: box.height }}>
                  <MockupFrame
                    html={document.html}
                    geometry={box.geometry}
                    scale={box.scale}
                    address={read.address}
                    title={m["design.clientScreen.frame"]({
                      title: read.screen.title,
                      support: label,
                    })}
                  />
                  {words && onPin ? (
                    <WordsLayer
                      html={document.html}
                      support={document.support}
                      geometry={box.geometry}
                      scale={box.scale}
                      threads={words.revision === read.revision ? words.threads : []}
                      canPin={words.canPin && read.canAnswer && said?.kind !== "asked"}
                      supportLabel={label}
                      onPin={(place, text) => onPin(document.support, place, text)}
                      m={m}
                    />
                  ) : null}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {validated ? (
        <p style={SAID}>
          <Icon
            name="check_circle"
            size={20}
            style={{ flex: "none", color: "var(--ko-green-text)" }}
          />
          <span>
            {validated.mine || !validated.by
              ? m["design.clientScreen.validatedMine"]({
                  date: day(validated.at),
                  supports: validatedOnWords(m, validated.supports),
                })
              : m["design.clientScreen.validatedBy"]({
                  person: validated.by,
                  date: day(validated.at),
                  supports: validatedOnWords(m, validated.supports),
                })}
          </span>
        </p>
      ) : said?.kind === "asked" ? (
        <p style={SAID}>
          <Icon name="send" size={20} style={{ flex: "none", color: "var(--ko-blue-text)" }} />
          <span>{m["design.clientScreen.asked"]()}</span>
        </p>
      ) : read.canAnswer ? (
        <div style={{ ...ROW, marginBlockStart: 17 }}>
          <Button
            variant="primary"
            icon="check"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={onValidate}
            style={{ ...FITS, paddingInline: 16 }}
          >
            {m["design.clientScreen.validate"]()}
          </Button>
          <Button
            variant="quiet"
            disabled={busy}
            onClick={onRequestChange}
            style={{ ...FITS, paddingInline: 14, fontWeight: 500 }}
          >
            {m["design.client.requestChange"]()}
          </Button>
          <span style={{ ...LEAD, fontSize: 14, paddingBlockEnd: 2 }}>
            {m["design.clientScreen.pin"]()}
          </span>
        </div>
      ) : null}
      {said?.kind === "failed" ? (
        <p
          role="alert"
          style={{ margin: "12px 0 0", fontSize: 14, color: "var(--ko-danger-text)" }}
        >
          {said.text}
        </p>
      ) : null}
      {words ? <WordsList threads={words.threads} m={m} /> : null}
    </div>
  );
}

/**
 * One screen she opened (KO-808), read with `mockups.clientScreen`: her answer goes through `mockups.validate` and
 * `mockups.requestChange`, with the revision she read. A screen not sent to her yet says so; a failed read offers a retry.
 */
export function ClientScreenPage({
  screenId,
  onBack,
  onAnswered,
  m,
}: {
  screenId: string;
  onBack(): void;
  /** Her answer changed the screen's state: the list and its counts are read again. */
  onAnswered(): void;
  m: Messages;
}) {
  const host = useModuleHost();
  const announce = useAnnounce();
  const { load, reload } = useClientScreen(screenId);
  const { words, reload: reloadWords } = useClientWords(screenId);
  const [said, setSaid] = useState<Said>(null);
  const [asking, setAsking] = useState(false);
  const errorText = (error: unknown) => host.proposalErrorText(error);
  if (load.phase === "loading") return <SkeletonList label={m["design.clientScreen.loading"]()} />;
  if (load.phase === "failed") {
    return (
      <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span>{m["design.clientScreen.loadFailed"]()}</span>
        <Button size="sm" onClick={() => void reload()}>
          {m["design.client.retry"]()}
        </Button>
      </div>
    );
  }
  if (load.phase === "missing") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16, alignItems: "flex-start" }}>
        <p style={LEAD}>{m["design.clientScreen.missing"]()}</p>
        <Button size="sm" icon="arrow_back" onClick={onBack}>
          {m["design.clientScreen.back"]()}
        </Button>
      </div>
    );
  }
  const { read } = load;
  const validate = async () => {
    setSaid({ kind: "busy" });
    try {
      await host.call("mockups.validate", {
        projectId: host.projectId,
        screenId,
        revision: read.revision,
      });
      await reload(true);
      setSaid(null);
      announce(m["design.clientScreen.validatedNow"]());
      onAnswered();
    } catch (error) {
      setSaid({ kind: "failed", text: errorText(error) ?? m["design.client.validateFailed"]() });
    }
  };
  return (
    <>
      <ClientScreenView
        read={read}
        onBack={onBack}
        onValidate={() => void validate()}
        onRequestChange={() => setAsking(true)}
        said={said}
        words={words}
        onPin={async (support, place, text) => {
          const sent = await host.call<{ number: number }>("mockups.comment", {
            projectId: host.projectId,
            screenId,
            revision: read.revision,
            support,
            ...("element" in place ? { element: place.element } : { point: place.point }),
            text,
          });
          announce(m["design.clientScreen.wordSent"]({ number: sent.number }));
          await reloadWords();
        }}
        m={m}
      />
      <ChangeDialog
        open={asking}
        subtitle={read.screen.title}
        note={
          read.agency.name
            ? m["design.clientScreen.note"]({ agency: read.agency.name, elide: read.agency.elide })
            : m["design.clientScreen.noteNoAgency"]()
        }
        onOpenChange={setAsking}
        onSend={async (text) => {
          await host.call("mockups.requestChange", {
            projectId: host.projectId,
            screenId,
            revision: read.revision,
            text,
          });
          setSaid({ kind: "asked" });
          announce(m["design.clientScreen.asked"]());
          onAnswered();
        }}
        errorText={errorText}
        m={m}
      />
    </>
  );
}
