import { avatarToneOf, initialsOf, KokloTile, useModuleHost } from "@koklo/shell";
import { Button, useAnnounce, useFormat } from "@koklo/ui";
import { type CSSProperties, useState } from "react";
import { agentOf } from "../../domain/drawings.ts";
import type { MockupScreen, SupportId } from "../../domain/screens.ts";
import type { MockupRead } from "../../operations/mockup.ts";
import type { SendRead } from "../../operations/send.ts";
import { firstName, since, useNow } from "./agent-tab.tsx";
import type { Messages } from "./words.ts";

type Mockup = NonNullable<MockupRead["mockup"]>;

const LINE: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: "17px",
  color: "var(--ko-muted)",
};

/** Past two days, a revision says the day it was sent rather than how long ago. */
const DAYS_AGO = 2 * 24 * 60 * 60_000;

/**
 * Who drew the revision and who sent it, above Koklo's check (board FinMaquettes): "Dessiné par Claude Code" (a local
 * agent, by its token's name before " · "), "Dessiné par Koklo" with Koklo's mark, or "Retouché par Awa" (a person);
 * then "Envoyé par Léa il y a 4 min · version 2". The avatar is the one who sent it.
 */
export function ReviewHeader({ mockup, m }: { mockup: Mockup; m: Messages }) {
  const now = useNow();
  const format = useFormat();
  const { drawnBy, pushedBy, revision } = mockup;
  const sender = pushedBy?.kind === "person" ? pushedBy.name : null;
  const koklo = drawnBy.kind === "koklo";
  const heading = koklo
    ? m["mockups.review.drawnByKoklo"]()
    : drawnBy.kind === "person"
      ? m["mockups.review.retouchedBy"]({ name: firstName(drawnBy.name) ?? drawnBy.name })
      : m["mockups.review.drawnBy"]({ name: agentOf(drawnBy.name) || drawnBy.name });
  const old = now - Date.parse(mockup.at) >= DAYS_AGO;
  const date = old ? format.date(mockup.at, { day: "numeric", month: "short" }) : "";
  const ago = since(m, mockup.at, now);
  const person = firstName(sender);
  const line = person
    ? old
      ? m["mockups.review.sentByOn"]({ person, date, revision })
      : m["mockups.review.sentBy"]({ person, since: ago, revision })
    : old
      ? m["mockups.review.sentOn"]({ date, revision })
      : m["mockups.review.sentSince"]({ since: ago, revision });
  const face = sender ?? drawnBy.name;
  return (
    <div
      data-review="drawn-by"
      style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBlock: "-2px 13px" }}
    >
      {koklo && !sender ? (
        <span style={{ display: "flex", marginBlockStart: 4, flex: "none" }}>
          <KokloTile size={28} letter="k" />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="ko-shell-avatar"
          data-tone={avatarToneOf(face)}
          style={{
            inlineSize: 28,
            blockSize: 28,
            fontSize: 11,
            marginBlockStart: 4,
            flex: "none",
          }}
        >
          {initialsOf(face)}
        </span>
      )}
      <div style={{ display: "flex", flexDirection: "column", minInlineSize: 0 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, lineHeight: "20px" }}>{heading}</h2>
        <p style={LINE}>{line}</p>
      </div>
    </div>
  );
}

/** `sur ordinateur et téléphone`: the supports she validated on, the last first as her page says it (board FinMarieEcranValide). */
export function supportsWords(m: Messages, supports: readonly SupportId[]): string {
  const names = [...supports].reverse().map((id) => m[SUPPORT_LOWER[id]]());
  if (names.length <= 1) return names[0] ?? "";
  return m["mockups.review.and"]({
    first: names.slice(0, -1).join(", "),
    second: names.at(-1) ?? "",
  });
}

const SUPPORT_LOWER = {
  phone: "mockups.support.phoneLower",
  desktop: "mockups.support.desktopLower",
  tablet: "mockups.support.tabletLower",
} as const satisfies Record<SupportId, keyof Messages>;

const WORDS: CSSProperties = {
  margin: 0,
  fontSize: 14,
  lineHeight: "20px",
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
};

/**
 * The changes the client asked on the screen (KO-808, "Demander un changement"), in the Avis tab, newest first: her
 * avatar, "Marie · hier · demande un changement" (and the version she read, when an earlier one), then her words as she
 * wrote them. Her pinned words and the answers are KO-809's.
 */
export function ChangeRequests({
  requests,
  revision,
  client,
  m,
}: {
  requests: MockupRead["requests"];
  revision: number;
  client: string;
  m: Messages;
}) {
  const now = useNow();
  const format = useFormat();
  return (
    <ul
      aria-label={m["mockups.requests.label"]()}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 14,
        margin: "2px 0 18px",
        padding: 0,
        listStyle: "none",
      }}
    >
      {requests.map((request) => {
        const name = firstName(request.author) ?? client;
        const when =
          now - Date.parse(request.at) >= DAYS_AGO
            ? m["mockups.requests.on"]({
                date: format.date(request.at, { day: "numeric", month: "short" }),
              })
            : m["mockups.requests.since"]({ since: since(m, request.at, now) });
        return (
          <li key={request.id} data-request={request.id} style={{ display: "flex", gap: 10 }}>
            <span
              aria-hidden="true"
              className="ko-shell-avatar"
              data-tone={avatarToneOf(request.author ?? client)}
              style={{ inlineSize: 28, blockSize: 28, fontSize: 11, flex: "none" }}
            >
              {initialsOf(request.author ?? client)}
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 2, minInlineSize: 0 }}>
              <p style={{ margin: 0, fontSize: 14, lineHeight: "20px" }}>
                <b style={{ fontWeight: 600 }}>{name}</b>
                <span style={{ color: "var(--ko-muted)" }}>
                  {" · "}
                  {when}
                  {" · "}
                  {request.revision === revision
                    ? m["mockups.requests.asked"]()
                    : m["mockups.requests.askedOn"]({ revision: request.revision })}
                </span>
              </p>
              <p dir="auto" style={WORDS}>
                {request.text}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** A message of the module's catalog by its key, when the refusal carries one of the module's keys. */
function refusalOf(
  m: Messages,
  error: { readonly key: string; readonly params: Readonly<Record<string, unknown>> } | undefined,
): string {
  const key = error?.key ?? "";
  const word = (m as unknown as Record<string, ((params: unknown) => string) | undefined>)[key];
  return key.startsWith("mockups.error.") && word
    ? word(error?.params ?? {})
    : m["mockups.review.failed"]();
}

/**
 * The foot of the Agent tab of a screen to review (board FinMaquettes): "Valider, envoyer à Marie"
 * (`mockups.sendToClient`: the screen goes to her and she is told) and `Demander une retouche`, which opens the Retouche
 * tab. A warning of Koklo's check never blocks sending; a support she validates on that is not drawn does, and the
 * reason shows under the button. A screen already with her, or validated, says so instead.
 */
export function ReviewActions({
  screen,
  client,
  validated,
  onSent,
  onRetouch,
  m,
}: {
  screen: MockupScreen;
  client: string;
  /** Her validation of the current revision (KO-808): the day and the supports she validated it on. */
  validated?: MockupRead["validated"];
  onSent(): void;
  onRetouch(): void;
  m: Messages;
}) {
  const { projectId, call, can, errorOf } = useModuleHost();
  const format = useFormat();
  const announce = useAnnounce();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  if (!can("design.write")) return null;
  if (screen.state === "with_client" || screen.state === "validated") {
    return (
      <p data-review="sent" style={{ ...LINE, fontSize: 14, lineHeight: "20px" }}>
        {screen.state === "validated"
          ? validated
            ? m["mockups.review.validatedOn"]({
                client,
                date: format
                  .date(validated.at, { day: "numeric", month: "short" })
                  .replace(/\.$/, ""),
                supports: supportsWords(m, validated.supports),
              })
            : m["mockups.review.validated"]({ client })
          : m["mockups.review.withClient"]({ client })}
      </p>
    );
  }
  if (screen.state !== "to_review") return null;
  const send = () => {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    call<SendRead>("mockups.sendToClient", { projectId, screenId: screen.id }).then(
      () => {
        setBusy(false);
        announce(m["mockups.review.done"]({ id: screen.id, client }));
        onSent();
      },
      (error: unknown) => {
        setBusy(false);
        setRefused(refusalOf(m, errorOf(error)));
      },
    );
  };
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {refused ? (
        <p role="alert" style={{ ...LINE, marginBlockEnd: 10, color: "var(--ko-danger-text)" }}>
          {refused}
        </p>
      ) : null}
      <Button
        variant="primary"
        aria-busy={busy || undefined}
        onClick={send}
        style={{ blockSize: 40, inlineSize: "100%", fontSize: 15 }}
      >
        {busy ? m["mockups.review.sending"]({ client }) : m["mockups.review.send"]({ client })}
      </Button>
      <Button
        variant="quiet"
        onClick={onRetouch}
        style={{
          marginBlockStart: 6,
          blockSize: 40,
          inlineSize: "100%",
          fontSize: 15,
          fontWeight: 450,
        }}
      >
        {m["mockups.review.retouch"]()}
      </Button>
    </div>
  );
}
