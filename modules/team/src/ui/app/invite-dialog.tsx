import { useModuleHost, useShell } from "@koklo/shell";
import { AppTile, Button, Icon, IconButton, Modal } from "@koklo/ui";
import {
  type ClipboardEvent,
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  type AssignableRole,
  addressesIn,
  DEFAULT_INVITED_ROLE,
  INVITATION_VALID_DAYS,
  type InvitationRow,
  isAddress,
  MAX_INVITATIONS,
  rolesToInvite,
  type TeamData,
} from "../../domain/team.ts";
import type { Messages } from "./labels.ts";
import { NOTE, STACK, VISUALLY_HIDDEN } from "./styles.ts";

const LABEL: CSSProperties = { fontSize: 14, fontWeight: 600 };
const CHOICE: CSSProperties = { display: "flex", alignItems: "center", gap: 10, fontSize: 15 };
const ALERT: CSSProperties = { margin: 0, fontSize: 13, color: "var(--ko-red-text)" };

/**
 * A person's role, a native list: a menu would open in the shell's layer, under the window's own scrim, which keeps
 * the pointer off everything outside the window. The look is the board's button.
 */
function RoleSelect({
  m,
  row,
  roles,
  disabled,
  onChange,
}: {
  m: Messages;
  row: InvitationRow;
  roles: readonly AssignableRole[];
  disabled: boolean;
  onChange(role: AssignableRole): void;
}) {
  return (
    <span style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
      <select
        value={row.role}
        disabled={disabled}
        aria-label={m["team.invite.roleOf"]({
          email: row.email,
          role: m[`team.role.${row.role}`](),
        })}
        onChange={(event) => onChange(event.target.value as AssignableRole)}
        style={{
          appearance: "none",
          blockSize: 34,
          padding: "0 34px 0 14px",
          border: "1px solid var(--ko-border)",
          borderRadius: 10,
          background: "var(--ko-raised)",
          color: "inherit",
          font: "inherit",
          fontSize: 14,
          fontWeight: 500,
        }}
      >
        {roles.map((role) => (
          <option key={role} value={role}>
            {m[`team.role.${role}`]()}
          </option>
        ))}
      </select>
      <Icon
        name="expand_more"
        size={18}
        style={{
          position: "absolute",
          insetInlineEnd: 10,
          pointerEvents: "none",
          color: "var(--ko-muted)",
        }}
      />
    </span>
  );
}

/**
 * The window that invites people (board FinEquipeInviter): the addresses as chips, each person's role, and how long
 * the invitation lasts. Nothing goes out before "Envoyer", and the server has the last word (`team.invite`): an
 * address already in the team, or already invited, is refused there as well as here.
 */
export function InviteDialog({
  m,
  open,
  team,
  start,
  onClose,
  onSent,
}: {
  m: Messages;
  open: boolean;
  team: TeamData;
  /** The people the form opens with: those Koklo prepared and the manager chose to edit. */
  start: readonly InvitationRow[];
  onClose(): void;
  /** The invitations went out: the number of people invited. */
  onSent(count: number): void;
}) {
  const host = useModuleHost();
  const { layer } = useShell();
  const [rows, setRows] = useState<readonly InvitationRow[]>(start);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState("");
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const hint = useId();
  const needed = useId();
  const reason = useId();
  const busy = useId();
  const someSoon = useId();
  const allLabel = useId();
  const someLabel = useId();
  const caller = team.members.find((member) => member.you);
  const roles = rolesToInvite(caller);
  const startRole = roles.includes(DEFAULT_INVITED_ROLE)
    ? DEFAULT_INVITED_ROLE
    : (roles[0] ?? DEFAULT_INVITED_ROLE);
  const taken = new Map<string, "member" | "invited">([
    ...team.invitations
      .filter((invitation) => invitation.status === "pending")
      .map((invitation) => [invitation.email.toLowerCase(), "invited"] as const),
    ...team.members.map((member) => [member.email.toLowerCase(), "member"] as const),
  ]);

  // Each opening starts from what it is given; closing forgets what was typed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `start` is read when the window opens
  useEffect(() => {
    if (!open) return;
    setRows(start);
    setDraft("");
    setProblem("");
    setFailure("");
  }, [open]);

  /**
   * What typing `text` would do: the rows it adds, the addresses that cannot be added (they stay in the field) and the
   * first reason. The same rules decide the rows and the count on the button.
   */
  function plan(text: string) {
    let next = rows;
    const rest: string[] = [];
    let said = "";
    for (const email of addressesIn(text)) {
      const reason = !isAddress(email)
        ? m["team.invite.errorAddress"]({ value: email })
        : next.some((row) => row.email === email)
          ? m["team.invite.errorDuplicate"]({ email })
          : taken.get(email) === "member"
            ? m["team.invite.errorMember"]({ email })
            : taken.get(email) === "invited"
              ? m["team.invite.errorInvited"]({ email })
              : next.length >= MAX_INVITATIONS
                ? m["team.invite.errorTooMany"]()
                : "";
      if (reason) {
        rest.push(email);
        said ||= reason;
      } else {
        next = [...next, { email, role: startRole }];
      }
    }
    return { next, rest, said };
  }

  /** Adds the addresses of `text`; what cannot be added stays in the field, with the first reason. */
  function add(text: string): { rows: readonly InvitationRow[]; left: number } {
    const { next, rest, said } = plan(text);
    setRows(next);
    setDraft(rest.join(", "));
    setProblem(said);
    return { rows: next, left: rest.length };
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if ((event.key === "Enter" || event.key === "," || event.key === ";") && draft.trim() !== "") {
      event.preventDefault();
      add(draft);
    } else if (event.key === "Backspace" && draft === "" && rows.length > 0) {
      // A familiar chip field: backspace on an empty field takes back the last address.
      setRows(rows.slice(0, -1));
    }
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    if (!/[\n,;\s]/.test(text.trim())) return;
    event.preventDefault();
    add(`${draft} ${text}`);
  };

  async function send() {
    // What is still in the field counts, so a single address needs no extra key.
    if (pending) return;
    const { rows: people, left } = draft.trim() === "" ? { rows, left: 0 } : add(draft);
    // An address that could not be added stays in the field with its reason: nothing goes out meanwhile.
    if (people.length === 0 || left > 0) return;
    setFailure("");
    setPending(true);
    try {
      await host.call("team.invite", { invitations: people });
      onSent(people.length);
    } catch (error) {
      setFailure(host.proposalErrorText(error) ?? m["team.invite.errorFailed"]());
    } finally {
      setPending(false);
    }
  }

  // What "Envoyer" would send: the rows, and what is still in the field once it is added, minus what is refused.
  const count = plan(draft).next.length;
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={m["team.invite.title"]({ organization: team.organizationName })}
      subtitle={m["team.invite.subtitle"]()}
      glyph="person_add"
      tile={<AppTile color="pink" icon="person_add" />}
      width={560}
      closeLabel={m["team.invite.close"]()}
      lift={318}
      container={layer}
      initialFocus={input}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        style={{ display: "flex", flexDirection: "column" }}
      >
        <div style={{ ...STACK, gap: 8, marginBlockStart: 23 }}>
          <label htmlFor="team-invite-address" style={{ ...LABEL, marginBlockEnd: 2 }}>
            {m["team.invite.addresses"]()}
          </label>
          <div
            style={{
              minBlockSize: 44,
              boxSizing: "border-box",
              padding: "6px 8px 7px",
              borderRadius: 12,
              border: "1px solid var(--ko-border-strong)",
              background: "var(--ko-raised)",
              display: "flex",
              flexWrap: "wrap",
              gap: "7px 4px",
              alignItems: "center",
            }}
          >
            {rows.map((row) => (
              <span
                key={row.email}
                style={{
                  blockSize: 30,
                  padding: "0 0 0 12px",
                  borderRadius: 15,
                  background: "var(--ko-chip)",
                  fontSize: 14,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0,
                }}
              >
                {row.email}
                <span style={{ display: "inline-flex", marginInlineStart: -4 }}>
                  <IconButton
                    icon="close"
                    size="sm"
                    label={m["team.invite.removeAddress"]({ email: row.email })}
                    disabled={pending}
                    onClick={() => {
                      setRows(rows.filter((other) => other.email !== row.email));
                      input.current?.focus();
                    }}
                  />
                </span>
              </span>
            ))}
            <input
              id="team-invite-address"
              ref={input}
              type="email"
              inputMode="email"
              autoComplete="off"
              value={draft}
              disabled={pending}
              placeholder={m["team.invite.addressPlaceholder"]()}
              aria-describedby={problem ? `${hint} ${reason}` : hint}
              aria-invalid={problem ? true : undefined}
              onChange={(event) => {
                setDraft(event.target.value);
                setProblem("");
              }}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              onBlur={() => {
                if (draft.trim() !== "") add(draft);
              }}
              style={{
                flex: 1,
                minInlineSize: 140,
                blockSize: 30,
                border: 0,
                background: "transparent",
                outline: "none",
                fontSize: 15,
                color: "inherit",
                font: "inherit",
              }}
            />
          </div>
          <span id={hint} style={{ ...NOTE, marginBlockStart: 1 }}>
            {m["team.invite.addressHint"]()}
          </span>
          {problem ? (
            <p id={reason} role="alert" style={ALERT}>
              {problem}
            </p>
          ) : null}
        </div>
        {rows.length > 0 ? (
          <div style={{ ...STACK, marginBlockStart: 21 }}>
            <span style={{ ...LABEL, marginBlockEnd: 5 }}>{m["team.invite.rolesTitle"]()}</span>
            {rows.map((row) => (
              <div
                key={row.email}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "8px 0",
                  borderBlockEnd: "1px solid var(--ko-border)",
                }}
              >
                <span
                  style={{
                    flex: 1,
                    minInlineSize: 0,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {row.email}
                </span>
                <RoleSelect
                  m={m}
                  row={row}
                  roles={roles}
                  disabled={pending}
                  onChange={(role) =>
                    setRows(rows.map((other) => (other === row ? { ...other, role } : other)))
                  }
                />
              </div>
            ))}
          </div>
        ) : null}
        <fieldset
          style={{
            border: 0,
            margin: "19px 0 0",
            padding: 0,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <legend style={{ ...LABEL, padding: 0, marginBlockEnd: 7 }}>
            {m["team.invite.projects"]()}
          </legend>
          {/* biome-ignore lint/a11y/useSemanticElements: the board draws this choice with the Material radio icons */}
          <div
            role="radio"
            aria-checked="true"
            tabIndex={0}
            aria-labelledby={allLabel}
            style={CHOICE}
          >
            <Icon
              name="radio_button_checked"
              size={20}
              style={{ fontVariationSettings: "'FILL' 1" }}
            />
            <span id={allLabel} style={{ position: "relative", insetBlockStart: 1 }}>
              {m["team.invite.projectsAll"]()}
            </span>
          </div>
          {/* The other choice is not built yet (spaces are not shown in the Team app): it is there as on the board,
              unavailable, and says why. It never selects. */}
          {/* biome-ignore lint/a11y/useSemanticElements: the board draws this choice with the Material radio icons */}
          <div
            role="radio"
            aria-checked="false"
            aria-disabled="true"
            tabIndex={0}
            aria-labelledby={someLabel}
            aria-describedby={someSoon}
            style={{ ...CHOICE, color: "var(--ko-muted)" }}
          >
            <Icon name="radio_button_unchecked" size={20} />
            <span id={someLabel}>{m["team.invite.projectsSome"]()}</span>
          </div>
          <span id={someSoon} style={VISUALLY_HIDDEN}>
            {m["team.invite.projectsSomeSoon"]()}
          </span>
        </fieldset>
        {failure ? (
          <p role="alert" style={{ ...ALERT, marginBlockStart: 14 }}>
            {failure}
          </p>
        ) : null}
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBlockStart: 24 }}>
          <span style={{ ...NOTE, flex: 1 }}>
            {m["team.invite.validFor"]({ days: INVITATION_VALID_DAYS })}
          </span>
          {count === 0 ? (
            <span id={needed} style={VISUALLY_HIDDEN}>
              {m["team.invite.needAddress"]()}
            </span>
          ) : null}
          {pending ? (
            <span id={busy} style={VISUALLY_HIDDEN}>
              {m["team.invite.busy"]()}
            </span>
          ) : null}
          <Button
            variant="quiet"
            aria-disabled={pending ? true : undefined}
            aria-describedby={pending ? busy : undefined}
            onClick={() => {
              if (!pending) onClose();
            }}
          >
            {m["team.invite.cancel"]()}
          </Button>
          <Button
            variant="primary"
            type="submit"
            aria-busy={pending}
            aria-disabled={pending || count === 0 ? true : undefined}
            aria-describedby={pending ? busy : count === 0 ? needed : undefined}
            onClick={(event) => {
              if (pending) {
                event.preventDefault();
              } else if (count === 0) {
                // Unavailable without the `disabled` attribute, so it stays reachable and says why.
                event.preventDefault();
                setProblem(m["team.invite.needAddress"]());
                input.current?.focus();
              }
            }}
          >
            {pending ? <Icon name="progress_activity" size={18} /> : null}
            {pending
              ? m["team.invite.sending"]()
              : count === 0
                ? m["team.invite.sendNone"]()
                : m["team.invite.send"]({ count })}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
