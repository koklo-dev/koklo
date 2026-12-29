import { Button, Icon, Pagination, paginate, useFormat } from "@koklo/ui";
import { type CSSProperties, useRef, useState } from "react";
import { Exchange, LaterList } from "./change-parts.tsx";
import {
  BOX,
  H1,
  H2,
  LEAD,
  type Messages,
  MUTED,
  NARROW,
  RequestChangeButton,
  ROW,
  RoundButton,
  STRONG,
  StateWord,
  UnclearButton,
} from "./parts.tsx";
import type { ClientGroup } from "./use-client-spec.ts";

const CARD: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: "6px 20px",
  inlineSize: "100%",
  minBlockSize: 76,
  padding: "12px 24px 12px 20px",
  border: 0,
  borderBlockEnd: "1px solid var(--ko-border)",
  background: "transparent",
  color: "inherit",
  font: "inherit",
  textAlign: "start",
  cursor: "pointer",
};

/** What a validation came to, said under the buttons. */
type Said = { readonly kind: "busy" } | { readonly kind: "failed"; readonly text: string } | null;

/**
 * A group as the client reads it (boards FinMarieValiderGroupe, FinMarieGroupeListe, FinMarieReponse): back, its title
 * and description, its state; the changes she asked and the team's answers; then its features as cards
 * (`Dans cette version` when some come later), each with how many things to check, ten a page; the features planned
 * later; then
 * "Valider ce groupe", "Demander un changement" (not while a request waits for its answer) and "Un mot pas clair ?".
 * Once validated: when, by whom, and no button.
 */
export function GroupPage({
  group,
  canValidate,
  canRequest = false,
  onBack,
  onOpen,
  onValidate,
  onValidated,
  errorText,
  onAsk,
  onRequestChange,
  m,
}: {
  group: ClientGroup;
  /** She may validate now (`functional.validate`, the version waits for her). */
  canValidate: boolean;
  /** She may ask for a change now (`functional.comment`, the version waits for her). */
  canRequest?: boolean;
  onBack(): void;
  /** Opens a feature by its place in the group (0 for the first). */
  onOpen(index: number): void;
  onValidate(): Promise<unknown>;
  /** The validation went through: the spec is read again. */
  onValidated(): Promise<unknown>;
  /** What the server said when the validation failed, in her language. */
  errorText(error: unknown): string | undefined;
  onAsk(): void;
  /** Opens the change request (KO-508). */
  onRequestChange?: () => void;
  m: Messages;
}) {
  const format = useFormat();
  const [page, setPage] = useState(1);
  const [said, setSaid] = useState<Said>(null);
  const [announced, setAnnounced] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const view = paginate(group.features.length, page);
  const validated = group.validated;
  const date = validated ? format.date(validated.at, { day: "numeric", month: "short" }) : "";
  const validate = async () => {
    setSaid({ kind: "busy" });
    try {
      await onValidate();
      await onValidated();
      setSaid(null);
      setAnnounced(m["functional.client.validated"]());
      title.current?.focus();
    } catch (error) {
      setSaid({
        kind: "failed",
        text: errorText(error) ?? m["functional.client.validateFailed"](),
      });
    }
  };
  const busy = said?.kind === "busy";
  const waiting = group.changes.some((change) => change.answer === null);
  const request = canRequest && !waiting ? onRequestChange : undefined;
  return (
    <div style={{ ...NARROW, gap: 18 }}>
      <div style={{ ...ROW, alignItems: "flex-start", flexWrap: "nowrap", gap: 14 }}>
        <RoundButton
          icon="chevron_left"
          directional
          label={m["functional.client.backTo"]({ page: m["functional.client.group"]() })}
          onClick={onBack}
        />
        <div style={{ display: "grid", gap: 6, flex: 1, minInlineSize: 0, paddingBlockStart: 2 }}>
          <h1 ref={title} tabIndex={-1} style={{ ...H1, outline: "none" }}>
            {group.title}
          </h1>
          {group.description ? <p style={LEAD}>{group.description}</p> : null}
        </div>
        <span style={{ paddingBlockStart: 10 }}>
          <StateWord state={group.state} m={m} />
        </span>
      </div>
      <p role="status" className="ko-visually-hidden">
        {busy ? m["functional.client.validating"]() : announced}
      </p>
      {validated ? (
        <p style={{ ...ROW, gap: 8, margin: 0, fontSize: 15 }}>
          <Icon name="check_circle" size={20} style={{ color: "var(--ko-green-text)" }} />
          {validated.mine
            ? m["functional.client.validatedMine"]({ date })
            : validated.by
              ? m["functional.client.validatedBy"]({ person: validated.by, date })
              : m["functional.client.validatedOn"]({ date })}
        </p>
      ) : null}
      {group.changes.length > 0 ? <Exchange changes={group.changes} m={m} /> : null}
      {group.later.length > 0 ? (
        <h2 style={{ ...H2, margin: "4px 0 -6px" }}>{m["functional.client.inVersion"]()}</h2>
      ) : null}
      <ul style={BOX} aria-label={m["functional.client.featuresTable"]()}>
        {group.features.slice((view.page - 1) * 10, view.page * 10).map((feature, at) => {
          const index = (view.page - 1) * 10 + at;
          return (
            <li key={`${index}-${feature.title}`} style={{ marginBlockEnd: -1 }}>
              <button type="button" style={CARD} onClick={() => onOpen(index)}>
                <span style={{ flex: "1 1 260px", minInlineSize: 0, display: "grid", gap: 4 }}>
                  <strong style={{ ...STRONG, fontSize: 17 }}>{feature.title}</strong>
                  {feature.summary ? (
                    <span style={{ ...MUTED, fontSize: 15 }}>{feature.summary}</span>
                  ) : null}
                </span>
                <span style={{ ...MUTED, fontSize: 14, minInlineSize: 150 }}>
                  {m["functional.client.checks"]({ count: feature.criteria.length })}
                </span>
                <Icon
                  name="chevron_right"
                  size={20}
                  directional
                  style={{ color: "var(--ko-muted)" }}
                />
              </button>
            </li>
          );
        })}
      </ul>
      <Pagination
        total={view.total}
        page={view.page}
        onPageChange={setPage}
        labels={{
          navigation: m["functional.client.featurePages"](),
          previous: m["functional.page.previous"](),
          next: m["functional.page.next"](),
          page: (number: number) => m["functional.page.page"]({ page: number }),
        }}
        formatRange={(range) => m["functional.page.range"](range)}
      />
      <LaterList later={group.later} m={m} />
      {said?.kind === "failed" ? (
        <p role="alert" style={{ margin: 0 }}>
          {said.text}
        </p>
      ) : null}
      {validated ? null : (
        <div style={{ ...ROW, gap: 10, paddingInlineEnd: 14 }}>
          {canValidate ? (
            <Button
              variant="primary"
              icon="check"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={() => void validate()}
            >
              {m["functional.client.validate"]()}
            </Button>
          ) : null}
          <RequestChangeButton m={m} onRequest={request} />
          <span style={{ marginInlineStart: "auto" }}>
            <UnclearButton m={m} onAsk={onAsk} />
          </span>
        </div>
      )}
    </div>
  );
}
