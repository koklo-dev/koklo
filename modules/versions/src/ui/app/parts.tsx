import type { bindMessages } from "@koklo/kit";
import { readOf, useModuleHost, useShell } from "@koklo/shell";
import { Button, Icon, Modal, Table, useFormat } from "@koklo/ui";
import { type CSSProperties, type FormEvent, useEffect, useId, useState } from "react";
import {
  beforeSubmission,
  compareNumbers,
  firstNameOf,
  signed,
  type VersionState,
  type VersionStep,
} from "../../domain/page.ts";
import type { versionsMessages } from "../../messages.ts";
import type { VersionPage } from "../../operations/specs.ts";
import {
  ACTIONS,
  BOX,
  CARD_HEAD,
  CARD_TITLES,
  CHECK_LINE,
  DIALOG_BODY,
  FILL,
  FROZEN,
  H2,
  H3,
  LEAD,
  MUTED,
  PARTS,
  PILL,
  PILL_WAITING,
  PROGRESS,
  STATE_CELL,
  STEP,
  STEP_BAR,
  STEP_DETAIL,
  STEP_NAME,
  STEPS,
  STEPS_BOX,
  STRONG,
  TEXTAREA,
  TRACK,
} from "./styles.ts";

export type Messages = ReturnType<typeof bindMessages<typeof versionsMessages>>;

/** The Tickets app (KO-901), which breaks a signed version down: the signed card opens it. */
const TICKETS_APP = "tickets";

/** What the signed card reads of `tickets.overview`, called by its id (Versions does not depend on the Tickets module). */
interface TicketsOverview {
  readonly version: { readonly number: string } | null;
  readonly brokenDown: boolean;
  readonly canManage: boolean;
}

const STATE_WORDS = {
  ideas: "versions.state.ideas",
  framing: "versions.state.framing",
  with_client: "versions.state.withClient",
  changes_requested: "versions.state.changesRequested",
  validated: "versions.state.validated",
  construction: "versions.state.construction",
  acceptance: "versions.state.acceptance",
  delivered: "versions.state.delivered",
} as const satisfies Record<VersionState, keyof Messages>;

/**
 * A version's state in a few words ("en cadrage", "à cadrer"); a version waiting for the client says whom when her name
 * is known ("chez Marie", KO-601).
 */
export const stateWord = (m: Messages, state: VersionState, client?: string | null): string =>
  state === "with_client" && client
    ? m["versions.state.withClientName"]({ client })
    : m[STATE_WORDS[state]]();

/** The state after the version's number: amber while it waits for the client. */
export function StatePill({ m, state }: { m: Messages; state: VersionState }) {
  return <span style={state === "with_client" ? PILL_WAITING : PILL}>{stateWord(m, state)}</span>;
}

const STEP_WORDS = {
  framing: "versions.step.framing",
  validation: "versions.step.validation",
  construction: "versions.step.construction",
  acceptance: "versions.step.acceptance",
  delivery: "versions.step.delivery",
} as const satisfies Record<VersionStep, keyof Messages>;

const BAR_COLORS = {
  done: "var(--ko-green)",
  current: "var(--ko-ink)",
  todo: "var(--ko-border)",
} as const;

const ICON_COLORS = {
  done: "var(--ko-green)",
  current: "var(--ko-text)",
  todo: "var(--ko-border-strong)",
} as const;

const STEP_ICONS = {
  done: "check_circle",
  current: "radio_button_checked",
  todo: "radio_button_unchecked",
} as const;

/** The five steps, the current one marked (boards FinVersionsPrete, FinVersionsChezMarie). */
export function Steps({ page, client, m }: { page: VersionPage; client: string; m: Messages }) {
  const format = useFormat();
  const { framing } = page;
  const ready = page.blockers.length === 0;
  const detailOf = (id: VersionStep, state: "done" | "current" | "todo"): string => {
    if (id === "framing" && state === "done") {
      return framing.frozenAt
        ? m["versions.step.framingDone"]({
            frozen: framing.frozen,
            date: format.date(framing.frozenAt, { day: "numeric", month: "short" }),
          })
        : "";
    }
    if (id === "framing" && state === "current") {
      return ready
        ? m["versions.step.framingReady"]({ frozen: framing.frozen })
        : m["versions.step.framingProgress"]({ frozen: framing.frozen, total: framing.total });
    }
    if (id === "validation" && state === "current") {
      return m["versions.step.withClient"]({ client });
    }
    if (id === "validation" && state === "done" && page.signature) {
      return m["versions.step.signedOn"]({
        date: format.date(page.signature.at, { day: "numeric", month: "short" }),
      });
    }
    // Signed and not cut into tickets yet: the Tickets app (sprint 9) takes it from there.
    if (id === "construction" && state === "current" && page.version.state === "validated") {
      return m["versions.step.toTickets"]();
    }
    return "";
  };
  return (
    <ol
      style={{ ...STEPS, ...STEPS_BOX }}
      aria-label={m["versions.step.label"]({ version: page.version.number })}
    >
      {page.steps.map((step) => (
        <li key={step.id} style={STEP} aria-current={step.state === "current" ? "step" : undefined}>
          <span aria-hidden="true" style={{ ...STEP_BAR, background: BAR_COLORS[step.state] }} />
          <span
            style={{
              ...STEP_NAME,
              ...(step.state === "current" ? STRONG : {}),
              ...(step.state === "todo" ? MUTED : {}),
            }}
          >
            <Icon
              name={STEP_ICONS[step.state]}
              size={16}
              style={{ color: ICON_COLORS[step.state] }}
            />
            {m[STEP_WORDS[step.id]]()}
          </span>
          <span style={STEP_DETAIL}>{detailOf(step.id, step.state)}</span>
        </li>
      ))}
    </ol>
  );
}

/** What the client receives, one line per part with content ("Ce que fera votre site · 6 groupes…"). */
function Receives({ page, m }: { page: VersionPage; m: Messages }) {
  return (
    <dl style={PARTS}>
      {page.receives.map((part) => (
        <div key={part.id} style={{ display: "contents" }}>
          <dt style={STRONG}>{m["versions.part.functional"]()}</dt>
          <dd style={{ margin: 0, color: "var(--ko-muted)" }}>
            {m["versions.part.functionalDetail"]({ groups: part.groups, features: part.features })}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** "Relancer Marie": the board's lighter outlined button, narrower and in medium weight. */
const REMIND: CSSProperties = { paddingInline: 14, fontWeight: 500, background: "transparent" };

/** "Annuler": the board's text button, in medium weight. */
const CANCEL: CSSProperties = { paddingInline: 14, fontWeight: 500 };

export interface CardActions {
  onSubmit(): void;
  onInvite(): void;
  onOpen(app: "functional" | "review"): void;
  onRemind(): void;
  /** Opens the answer to one of her change requests (KO-508). */
  onAnswer?(change: Change): void;
  /** Opens the page of the version a change was planned in (KO-607): "Voir v0.2.0". */
  onOpenVersion?(number: string): void;
}

/** A change the client asked for on the version (KO-508). */
export type Change = VersionPage["changes"][number];

interface CardProps {
  readonly page: VersionPage;
  /** The client's first name, or "votre client". */
  readonly client: string;
  readonly actions: CardActions;
  readonly reminding: boolean;
  readonly said: { readonly text: string; readonly refused: boolean } | null;
  readonly m: Messages;
}

/** What the last action said under the card: done (`status`) or refused (`alert`). */
function Said({ said }: { said: CardProps["said"] }) {
  if (!said) return null;
  return (
    <p role={said.refused ? "alert" : "status"} style={LEAD}>
      {said.text}
    </p>
  );
}

/** How far the client got, one line per part (KO-507 fills the groups she validated). */
function ProgressLines({ page, client, m }: Pick<CardProps, "page" | "client" | "m">) {
  if (page.progress.length === 0) return null;
  return (
    <ul style={PROGRESS} aria-label={m["versions.client.progress"]({ client })}>
      {page.progress.map((line) => (
        <li key={line.part} style={{ display: "contents" }}>
          <span style={STRONG}>{m["versions.progress.functional"]()}</span>
          <span style={TRACK}>
            <span
              style={{
                ...FILL,
                inlineSize: `${line.total > 0 ? (line.validated / line.total) * 100 : 0}%`,
              }}
            />
          </span>
          <span style={MUTED}>
            {m["versions.progress.groups"]({ validated: line.validated, total: line.total })}
          </span>
        </li>
      ))}
    </ul>
  );
}

const CHANGE_LINE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  margin: 0,
  paddingBlockStart: 4,
  fontSize: 15,
};

/** What a change request says on the card: the group (and feature) and her words, then who answered, if anyone. */
function changeText(change: Change, m: Messages, date: (at: string) => string): string {
  const asked = change.item
    ? m["versions.changes.openFeature"]({
        group: change.part,
        feature: change.item,
        text: change.text,
      })
    : m["versions.changes.open"]({ group: change.part, text: change.text });
  if (!change.answer) return asked;
  const when = date(change.answer.at);
  const by = change.answer.by?.split(/\s+/)[0];
  // Planned with the answer (KO-607): who put it in which version, with a link to it (board FinVersionsChezMarie).
  if (change.plannedIn) {
    return `${asked} ${
      by
        ? m["versions.changes.planned"]({ person: by, version: change.plannedIn })
        : m["versions.changes.plannedNoName"]({ version: change.plannedIn })
    }`;
  }
  return `${asked} ${
    by
      ? m["versions.changes.answered"]({ person: by, date: when })
      : m["versions.changes.answeredNoName"]({ date: when })
  }`;
}

/**
 * Her change requests under her progress (board FinVersionsChezMarie's request line): one line each, "Répondre" on the
 * open ones for a person who may answer; an answered one says who answered and when.
 */
function ChangeLines({
  page,
  client,
  actions,
  m,
}: Pick<CardProps, "page" | "client" | "actions" | "m">) {
  const format = useFormat();
  if (page.changes.length === 0) return null;
  const date = (at: string) => format.date(at, { day: "numeric", month: "short" });
  return (
    <ul
      style={{
        margin: 0,
        padding: 0,
        listStyle: "none",
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
      aria-label={m["versions.changes.label"]({ client })}
    >
      {page.changes.map((change) => (
        <li key={change.id} style={CHANGE_LINE}>
          <Icon name="forum" size={20} style={{ color: "var(--ko-blue-text)", flex: "none" }} />
          <span dir="auto" style={{ flex: 1, minInlineSize: 0, overflowWrap: "anywhere" }}>
            {changeText(change, m, date)}
          </span>
          {change.answerWith && actions.onAnswer ? (
            <Button variant="quiet" style={CANCEL} onClick={() => actions.onAnswer?.(change)}>
              {m["versions.changes.reply"]()}
            </Button>
          ) : change.plannedIn && actions.onOpenVersion ? (
            <Button
              variant="quiet"
              style={CANCEL}
              onClick={() => change.plannedIn && actions.onOpenVersion?.(change.plannedIn)}
            >
              {m["versions.changes.see"]({ version: change.plannedIn })}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * `Chez Marie depuis le 7 févr.` (board FinVersionsChezMarie): where she stands, and "Relancer Marie". A version handed
 * over before submissions were stored has no date and no reminder.
 */
function ClientCard({ page, client, actions, reminding, said, m }: CardProps) {
  const format = useFormat();
  const titleId = useId();
  const at = page.submission?.at;
  const title = at
    ? m["versions.client.title"]({
        client,
        date: format.date(at, { day: "numeric", month: "short" }),
      })
    : m["versions.client.titleUndated"]({ client });
  return (
    <section style={BOX} aria-labelledby={titleId}>
      <div style={CARD_HEAD}>
        <div style={CARD_TITLES}>
          <h2 id={titleId} style={H2}>
            {title}
          </h2>
          <p style={LEAD}>{m["versions.client.lead"]({ client })}</p>
        </div>
        {page.canManage && page.submission ? (
          <Button onClick={actions.onRemind} disabled={reminding} style={REMIND}>
            {reminding ? m["versions.client.reminding"]() : m["versions.client.remind"]({ client })}
          </Button>
        ) : null}
      </div>
      <ProgressLines page={page} client={client} m={m} />
      <ChangeLines page={page} client={client} actions={actions} m={m} />
      <Said said={said} />
    </section>
  );
}

/** Not ready yet: the Functional spec to freeze, or Koklo's proposals to review first. */
function NotReadyCard({ page, client, actions, m }: CardProps) {
  const titleId = useId();
  const version = page.version.number;
  const review = page.blockers.includes("toReview");
  const notFrozen = page.blockers.includes("notFrozen");
  return (
    <section style={BOX} aria-labelledby={titleId}>
      <div style={CARD_HEAD}>
        <div style={CARD_TITLES}>
          <h2 id={titleId} style={H2}>
            {m["versions.notReady.title"]({ client })}
          </h2>
          {notFrozen ? (
            <p style={LEAD}>{m["versions.notReady.notFrozen"]({ version, client })}</p>
          ) : null}
          {review ? (
            <p style={LEAD}>{m["versions.notReady.toReview"]({ count: page.toReview })}</p>
          ) : null}
          {page.blockers.includes("reviewHidden") ? (
            <p style={LEAD}>{m["versions.notReady.reviewHidden"]()}</p>
          ) : null}
        </div>
        {review || notFrozen ? (
          <Button onClick={() => actions.onOpen(review ? "review" : "functional")}>
            {review ? m["versions.notReady.openReview"]() : m["versions.notReady.openFunctional"]()}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/** `Prête pour Marie` (board FinVersionsPrete), or "Inviter votre client" when the project has no client account. */
function ReadyCard({ page, client, actions, said, m }: CardProps) {
  const titleId = useId();
  const noClient = page.blockers.includes("noClient");
  const action = noClient ? (
    <Button variant="primary" onClick={actions.onInvite}>
      {m["versions.ready.invite"]()}
    </Button>
  ) : (
    <Button variant="primary" onClick={actions.onSubmit}>
      {m["versions.ready.submit"]({ client })}
    </Button>
  );
  return (
    <section style={BOX} aria-labelledby={titleId}>
      <div style={CARD_HEAD}>
        <div style={CARD_TITLES}>
          <h2 id={titleId} style={H2}>
            {m["versions.ready.title"]({ client })}
          </h2>
          <p style={LEAD}>
            {noClient
              ? m["versions.ready.noClient"]({ version: page.version.number })
              : m["versions.ready.lead"]({ client })}
          </p>
        </div>
        {page.canManage ? action : null}
      </div>
      <Receives page={page} m={m} />
      <Said said={said} />
    </section>
  );
}

const TAG_LINE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  margin: 0,
  fontSize: 15,
};

/** The tag's name in the sentence, as the board writes it: `spec-v0.1.0` in a code box. */
const TAG_CODE: CSSProperties = {
  fontFamily: "var(--ko-font-mono)",
  fontSize: 14,
  padding: "2px 6px",
  borderRadius: 6,
  background: "var(--ko-sunken)",
};

/** A sentence with `{tag}` in it, the tag shown as code. */
function WithTag({ text, tag }: { text: (tag: string) => string; tag: string }) {
  const [before = "", after = ""] = text("\u0000").split("\u0000");
  return (
    <span>
      {before}
      <code style={TAG_CODE}>{tag}</code>
      {after}
    </span>
  );
}

/**
 * The tag line of a signed version (KO-606): set (`Koklo a posé le repère spec-v0.1.0`), pending while the sync or
 * GitHub has not let Koklo set it, failed after its retries, or blocked by a tag of that name set by hand, which Koklo
 * never moves.
 */
function TagLine({ tag, m }: { tag: NonNullable<VersionPage["signature"]>["tag"]; m: Messages }) {
  if (tag.state === "set") {
    return (
      <p style={TAG_LINE}>
        <Icon name="verified" size={20} style={{ color: "var(--ko-green-text)" }} />
        <WithTag text={(name) => m["versions.signed.tagSet"]({ tag: name })} tag={tag.name} />
      </p>
    );
  }
  if (tag.reason === "taken") {
    return (
      <p style={TAG_LINE}>
        <Icon name="warning" size={20} style={{ color: "var(--ko-amber-text)" }} />
        <WithTag text={(name) => m["versions.signed.tagTaken"]({ tag: name })} tag={tag.name} />
      </p>
    );
  }
  if (tag.state === "failed") {
    return (
      <p style={TAG_LINE}>
        <Icon name="warning" size={20} style={{ color: "var(--ko-amber-text)" }} />
        <WithTag text={(name) => m["versions.signed.tagFailed"]({ tag: name })} tag={tag.name} />
      </p>
    );
  }
  return (
    <p style={TAG_LINE}>
      <Icon name="schedule" size={20} style={{ color: "var(--ko-muted)" }} />
      {m["versions.signed.tagPending"]()}
    </p>
  );
}

/**
 * `Signée par Marie le 9 févr.` (board FinVersionsSignee, KO-605): who signed and when, that the content no longer moves
 * and where a change goes (the next version by number, else `une version suivante`), and the tag line (KO-606). Where
 * the Tickets app is on (KO-901), `Générer les tickets` opens it on the breakdown while the version has no tickets, for
 * those who may create them; once they exist, `Ouvrir les tickets`.
 */
/**
 * The Tickets app's button on a signed version (KO-901): `tickets.overview` for that version, read through the windows'
 * shared reads and again when something changed; nothing while it is read, when it fails, or where the app is off.
 */
function TicketsButton({ version, m }: { version: string; m: Messages }) {
  const host = useModuleHost();
  const { openApp, hasApp } = useShell();
  const on = hasApp(TICKETS_APP);
  const read = readOf(host);
  const { projectId, onChanged } = host;
  const [tickets, setTickets] = useState<TicketsOverview>();
  useEffect(() => {
    if (!on) return;
    let current = true;
    const load = () =>
      read<TicketsOverview>("tickets.overview", { projectId, versionId: version }).then(
        (overview) => current && setTickets(overview),
        () => undefined,
      );
    void load();
    const stop = onChanged?.(() => void load());
    return () => {
      current = false;
      stop?.();
    };
  }, [on, read, onChanged, projectId, version]);
  if (!on || !tickets || tickets.version?.number !== version) return null;
  if (tickets.brokenDown) {
    return (
      <Button variant="primary" onClick={() => openApp(TICKETS_APP, "/sprints")}>
        {m["versions.signed.openTickets"]()}
      </Button>
    );
  }
  if (!tickets.canManage) return null;
  return (
    <Button variant="primary" onClick={() => openApp(TICKETS_APP, "/breakdown")}>
      {m["versions.signed.generateTickets"]()}
    </Button>
  );
}

function SignedCard({ page, m }: Pick<CardProps, "page" | "m">) {
  const format = useFormat();
  const titleId = useId();
  const signature = page.signature;
  if (!signature) return null;
  const date = format.date(signature.at, { day: "numeric", month: "short" });
  const by = signature.by ? firstNameOf(signature.by) : "";
  const version = page.version.number;
  const next = page.versions
    .map((item) => item.number)
    .filter((number) => compareNumbers(number, version) > 0)
    .sort(compareNumbers)[0];
  return (
    <section style={BOX} aria-labelledby={titleId}>
      <div style={CARD_HEAD}>
        <div style={CARD_TITLES}>
          <h2 id={titleId} style={H2}>
            {by
              ? m["versions.signed.title"]({ client: by, date })
              : m["versions.signed.titleNoName"]({ date })}
          </h2>
          <p style={LEAD}>
            {next
              ? m["versions.signed.lead"]({ version, next })
              : m["versions.signed.leadNoNext"]({ version })}
          </p>
        </div>
        <TicketsButton version={version} m={m} />
      </div>
      <TagLine tag={signature.tag} m={m} />
    </section>
  );
}

/**
 * A `spec-vX.Y.Z` tag of the version's number that someone set by hand (ADR 0002, KO-606): said, with the commit it
 * points to, and never imported. A signed version whose own tag it blocks says so in its tag line instead.
 */
export function HandTagNote({ page, m }: { page: VersionPage; m: Messages }) {
  const hand = page.handTag;
  if (!hand || page.signature?.tag.reason === "taken") return null;
  return (
    <p style={{ ...TAG_LINE, color: "var(--ko-muted)" }}>
      <Icon name="info" size={20} />
      <WithTag
        text={(name) => m["versions.tag.byHand"]({ tag: name, commit: hand.sha.slice(0, 7) })}
        tag={hand.name}
      />
    </p>
  );
}

/**
 * The block under the steps, by where the version stands: with the client, not ready yet (what keeps it), or ready for
 * the client, with or without a client account to give it to. A version she asked changes on is submitted again; a
 * signed one says who signed it and when (KO-605).
 */
export function NextCard(props: CardProps) {
  const state = props.page.version.state;
  if (state === "with_client") return <ClientCard {...props} />;
  if (signed(state)) return <SignedCard page={props.page} m={props.m} />;
  if (!beforeSubmission(state)) return null;
  const blocked = props.page.blockers.some((blocker) => blocker !== "noClient");
  return blocked ? <NotReadyCard {...props} /> : <ReadyCard {...props} />;
}

const DELIVERABLE_WORDS = {
  functional: "versions.deliverable.functional",
  data: "versions.deliverable.data",
  architecture: "versions.deliverable.architecture",
  technical: "versions.deliverable.technical",
  security: "versions.deliverable.security",
  design: "versions.deliverable.design",
  quality: "versions.deliverable.quality",
} as const satisfies Record<VersionPage["contents"][number]["deliverable"], keyof Messages>;

const DELIVERABLE_STATES = {
  todo: "versions.deliverableState.todo",
  in_progress: "versions.deliverableState.inProgress",
  frozen: "versions.deliverableState.frozen",
  dismissed: "versions.deliverableState.dismissed",
} as const satisfies Record<VersionPage["contents"][number]["state"], keyof Messages>;

type Line = VersionPage["contents"][number];

/** The Kit's words for what a deliverable holds (`6 tables · 31 champs`, KO-1302). */
const UNIT_WORDS = {
  item: "versions.unit.item",
  group: "versions.unit.group",
  table: "versions.unit.table",
  field: "versions.unit.field",
  sample: "versions.unit.sample",
  choice: "versions.unit.choice",
  operation: "versions.unit.operation",
  requirement: "versions.unit.requirement",
  environment: "versions.unit.environment",
  component: "versions.unit.component",
  decision: "versions.unit.decision",
  flow: "versions.unit.flow",
} as const satisfies Record<Line["measures"][number]["unit"], keyof Messages>;

/** "Contenu de v0.1.0": each deliverable, what it holds and its state; a row opens the deliverable's window. */
export function Contents({
  page,
  onOpen,
  m,
}: {
  page: VersionPage;
  onOpen: (deliverable: Line["deliverable"]) => void;
  m: Messages;
}) {
  const titleId = useId();
  const stateStyle = (line: Line): CSSProperties =>
    line.state === "frozen" ? FROZEN : line.state === "in_progress" ? {} : MUTED;
  return (
    <section
      style={{ display: "flex", flexDirection: "column", gap: 10 }}
      aria-labelledby={titleId}
    >
      <h2 id={titleId} style={H3}>
        {m["versions.contents.title"]({ version: page.version.number })}
      </h2>
      <Table<Line>
        className="ko-table--list ko-table--stack"
        label={m["versions.contents.title"]({ version: page.version.number })}
        rows={page.contents}
        rowKey={(line) => line.deliverable}
        onRowClick={(line) => onOpen(line.deliverable)}
        columns={[
          {
            id: "deliverable",
            header: m["versions.contents.deliverable"](),
            cell: (line) => (
              <span>
                <span style={STRONG}>{m[DELIVERABLE_WORDS[line.deliverable]]()}</span>
                {line.counts ? (
                  <span style={{ ...MUTED, fontSize: 14 }}>
                    {" · "}
                    {m["versions.contents.counts"](line.counts)}
                  </span>
                ) : line.measures.length > 0 ? (
                  <span style={{ ...MUTED, fontSize: 14 }}>
                    {" · "}
                    {line.measures
                      .map((measure) => m[UNIT_WORDS[measure.unit]]({ count: measure.count }))
                      .join(" · ")}
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            id: "state",
            header: m["versions.contents.state"](),
            width: "166px",
            cell: (line) => (
              <span style={{ ...STATE_CELL, ...stateStyle(line) }}>
                {m[DELIVERABLE_STATES[line.state]]()}
              </span>
            ),
          },
          {
            id: "open",
            header: (
              <span className="ko-visually-hidden">{m["versions.contents.openColumn"]()}</span>
            ),
            width: "50px",
            cell: (line) => (
              <Icon
                name="chevron_right"
                size={20}
                directional
                className="ko-table__chevron"
                aria-label={m["versions.contents.open"]({
                  deliverable: m[DELIVERABLE_WORDS[line.deliverable]](),
                })}
              />
            ),
          },
        ]}
      />
    </section>
  );
}

/** The note and the sending state of the dialog; the note is written again each time it closes. */
function useSubmitForm(
  written: string,
  onOpenChange: (open: boolean) => void,
  onConfirm: (note: string) => Promise<void>,
  failed: string,
) {
  const [note, setNote] = useState(written);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (next: boolean) => {
    if (busy) return;
    if (!next) {
      setNote(written);
      setError(null);
    }
    onOpenChange(next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    onConfirm(note).then(
      () => setBusy(false),
      (failure: unknown) => {
        setBusy(false);
        setError(failure instanceof Error && failure.message ? failure.message : failed);
      },
    );
  };
  return { note, setNote, busy, error, change, submit };
}

/**
 * "Soumettre v0.1.0 à Marie" (board FinVersionsSoumettre): who receives it, the line that nothing waits in the Review,
 * a word for her already written, and what happens next. The dialog stays open with what was typed when it fails.
 */
export function SubmitDialog({
  open,
  page,
  onOpenChange,
  onConfirm,
  m,
}: {
  open: boolean;
  page: VersionPage;
  onOpenChange: (open: boolean) => void;
  /** Rejects with the reason to show when the version was not submitted: the dialog says it and keeps the note. */
  onConfirm: (note: string) => Promise<void>;
  m: Messages;
}) {
  const client = page.client;
  const firstName = client?.firstName ?? m["versions.client.fallbackName"]();
  const version = page.version.number;
  const written = m[version === "0.1.0" ? "versions.submit.wordFirst" : "versions.submit.wordNext"](
    {
      client: firstName,
      version,
    },
  );
  const form = useSubmitForm(written, onOpenChange, onConfirm, m["versions.submit.failed"]());
  const fieldId = useId();
  const who = client?.company
    ? m["versions.submit.who"]({ name: client.name, company: client.company })
    : client?.name;
  return (
    <Modal
      open={open}
      onOpenChange={form.change}
      title={m["versions.submit.title"]({ version, client: firstName })}
      subtitle={who}
      closeLabel={m["versions.submit.close"]()}
    >
      <form onSubmit={form.submit} style={DIALOG_BODY}>
        <p style={{ ...CHECK_LINE, margin: 0, fontSize: 15 }}>
          <Icon name="check_circle" size={20} style={{ color: "var(--ko-green-text)" }} />
          {m["versions.submit.allReviewed"]()}
        </p>
        <label htmlFor={fieldId} style={STRONG}>
          {m["versions.submit.word"]({ client: firstName })}
        </label>
        <textarea
          id={fieldId}
          style={TEXTAREA}
          rows={3}
          maxLength={2000}
          value={form.note}
          onChange={(event) => form.setNote(event.target.value)}
        />
        <p style={{ ...LEAD, fontSize: 14 }}>{m["versions.submit.note"]({ client: firstName })}</p>
        {form.error ? (
          <p role="alert" style={{ margin: 0, color: "var(--ko-danger-text)" }}>
            {form.error}
          </p>
        ) : null}
        <div style={ACTIONS}>
          <Button
            variant="quiet"
            onClick={() => form.change(false)}
            disabled={form.busy}
            style={CANCEL}
          >
            {m["versions.submit.cancel"]()}
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon="send"
            disabled={form.busy}
            aria-busy={form.busy}
          >
            {form.busy
              ? m["versions.submit.sending"]()
              : m["versions.submit.send"]({ client: firstName })}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Where an answer plans the change (KO-607): nowhere, a version by its number, or a version opened for it. */
export type PlanChoice =
  | { readonly kind: "none" }
  | { readonly kind: "version"; readonly number: string }
  | {
      readonly kind: "new";
    };

const NEW_VERSION = "new";

/** The versions a change can go into: the unsigned versions above the one she asked on, lowest first. */
export function planTargets(page: VersionPage): string[] {
  return page.versions
    .filter((line) => compareNumbers(line.number, page.version.number) > 0 && !signed(line.state))
    .map((line) => line.number)
    .sort(compareNumbers);
}

const PLAN_SELECT: CSSProperties = {
  alignSelf: "flex-start",
  minBlockSize: 36,
  padding: "4px 10px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 10,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 15,
  fontWeight: 600,
};

/**
 * "Répondre à Marie" (KO-508): what she asked, on which group and when, the answer, and that she reads it on the group.
 * The version picker (KO-607) plans the change with the answer, in one of the unsigned versions above (or a new version, for
 * a person who may open one): choosing a version writes the board's answer when none is typed yet. The dialog keeps the
 * answer when it fails.
 */
export function AnswerDialog({
  change,
  client,
  targets,
  canCreate,
  onClose,
  onConfirm,
  m,
}: {
  change: Change | null;
  client: string;
  /** The versions the change can go into (`planTargets`). */
  targets: readonly string[];
  /** The person may open a version for it (`versions.manage`). */
  canCreate: boolean;
  onClose(): void;
  /** Rejects with the reason to show when the answer was not sent. */
  onConfirm(change: Change, text: string, plan: PlanChoice): Promise<void>;
  m: Messages;
}) {
  const format = useFormat();
  const [text, setText] = useState("");
  const [plan, setPlan] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const planId = useId();
  const close = () => {
    if (busy) return;
    setText("");
    setPlan("");
    setError(null);
    onClose();
  };
  const choice: PlanChoice =
    plan === ""
      ? { kind: "none" }
      : plan === NEW_VERSION
        ? { kind: "new" }
        : { kind: "version", number: plan };
  const choose = (next: string) => {
    setPlan(next);
    if (next !== "" && text.trim() === "") setText(m["versions.answer.plannedWord"]());
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!change || busy || text.trim() === "") return;
    setBusy(true);
    setError(null);
    onConfirm(change, text, choice).then(
      () => {
        setBusy(false);
        setText("");
        setPlan("");
        onClose();
      },
      (failure: unknown) => {
        setBusy(false);
        setError(
          failure instanceof Error && failure.message
            ? failure.message
            : m["versions.answer.failed"](),
        );
      },
    );
  };
  const plannable = targets.length > 0 || canCreate;
  return (
    <Modal
      open={change !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={m["versions.answer.title"]({ client })}
      subtitle={
        change ? (change.item ? `${change.part} · ${change.item}` : change.part) : undefined
      }
      closeLabel={m["versions.answer.close"]()}
    >
      {change ? (
        <form onSubmit={submit} style={DIALOG_BODY}>
          <blockquote style={{ margin: 0, display: "grid", gap: 2 }}>
            <span style={{ ...MUTED, fontSize: 14 }}>
              {m["versions.answer.asked"]({
                date: format.date(change.at, { day: "numeric", month: "short" }),
              })}
            </span>
            <span
              dir="auto"
              style={{ fontSize: 15, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
            >
              {m["versions.answer.quote"]({ text: change.text })}
            </span>
          </blockquote>
          {plannable ? (
            <div style={{ display: "grid", gap: 8 }}>
              <label htmlFor={planId} style={STRONG}>
                {m["versions.answer.plan"]()}
              </label>
              <select
                id={planId}
                value={plan}
                disabled={busy}
                onChange={(event) => choose(event.target.value)}
                style={PLAN_SELECT}
              >
                <option value="">{m["versions.answer.planNone"]()}</option>
                {targets.map((number) => (
                  <option key={number} value={number}>
                    {m["versions.answer.planVersion"]({ version: number })}
                  </option>
                ))}
                {canCreate ? (
                  <option value={NEW_VERSION}>{m["versions.answer.planNew"]()}</option>
                ) : null}
              </select>
              {plan !== "" ? (
                <p style={{ ...LEAD, fontSize: 14 }}>{m["versions.answer.plannedNote"]()}</p>
              ) : null}
            </div>
          ) : null}
          <label htmlFor={fieldId} style={STRONG}>
            {m["versions.answer.label"]()}
          </label>
          <textarea
            id={fieldId}
            style={TEXTAREA}
            rows={4}
            maxLength={2000}
            value={text}
            readOnly={busy}
            onChange={(event) => setText(event.target.value)}
          />
          <p style={{ ...LEAD, fontSize: 14 }}>{m["versions.answer.note"]({ client })}</p>
          {error ? (
            <p role="alert" style={{ margin: 0, color: "var(--ko-danger-text)" }}>
              {error}
            </p>
          ) : null}
          <div style={ACTIONS}>
            <Button variant="quiet" onClick={close} disabled={busy} style={CANCEL}>
              {m["versions.answer.cancel"]()}
            </Button>
            <Button
              type="submit"
              variant="primary"
              icon="send"
              disabled={busy || text.trim() === ""}
              aria-busy={busy || undefined}
            >
              {busy ? m["versions.answer.sending"]() : m["versions.answer.send"]()}
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
