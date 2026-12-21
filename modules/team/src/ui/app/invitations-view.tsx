import { Button, ConfirmDialog, Icon, useFormat } from "@koklo/ui";
import { useId, useState } from "react";
import type { Invitation, TeamData } from "../../domain/team.ts";
import { EmptyInvitations } from "./empty-invitations.tsx";
import { Header } from "./header.tsx";
import type { Messages } from "./labels.ts";
import {
  FRAME,
  HEAD_ROW,
  NOTE,
  ROW,
  STACK,
  SUB,
  TABLE,
  TD,
  TH,
  VISUALLY_HIDDEN,
} from "./styles.ts";

const ICONS = { accepted: "check_circle", pending: "send", expired: "schedule" } as const;
const TONES = {
  accepted: "var(--ko-green)",
  pending: "var(--ko-muted)",
  expired: "var(--ko-amber-text)",
} as const;

function Status({ m, invitation }: { m: Messages; invitation: Invitation }) {
  const format = useFormat();
  const day = (iso: string) => format.date(iso, { day: "numeric", month: "long" });
  const text = {
    accepted: {
      label: m["team.invitations.accepted"](),
      sub: invitation.acceptedAt
        ? m["team.invitations.acceptedOn"]({ date: day(invitation.acceptedAt) })
        : undefined,
    },
    pending: {
      label: m["team.invitations.pending"](),
      sub: m["team.invitations.pendingUntil"]({ date: day(invitation.expiresAt) }),
    },
    expired: {
      label: m["team.invitations.expired"](),
      sub: m["team.invitations.expiredOn"]({ date: day(invitation.expiresAt) }),
    },
  }[invitation.status];
  return (
    <span style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
      <Icon
        name={ICONS[invitation.status]}
        size={20}
        style={{
          color: TONES[invitation.status],
          fontVariationSettings: invitation.status === "accepted" ? "'FILL' 1" : undefined,
        }}
      />
      <span style={STACK}>
        <span
          style={{
            fontWeight: 600,
            ...(invitation.status === "accepted" ? { color: "var(--ko-green-text)" } : {}),
          }}
        >
          {text.label}
        </span>
        {text.sub ? <span style={SUB}>{text.sub}</span> : null}
      </span>
    </span>
  );
}

export interface InvitationActions {
  resend(invitation: Invitation): void;
  cancel(invitation: Invitation): void;
}

/**
 * What the manager does with an invitation that has not been accepted: send it again (a new 7 days), or cancel it. Both
 * stay reachable while a change is running or when the invitation is an Owner's and the manager is not one: they say
 * why (`aria-disabled` and its reason) instead of disappearing or being switched off.
 */
function RowActions({
  m,
  invitation,
  pending,
  ownerOnly,
  actions,
  askCancel,
}: {
  m: Messages;
  invitation: Invitation;
  pending: boolean;
  /** The invitation gives the Owner role and the manager is not an Owner: only an Owner touches it. */
  ownerOnly: boolean;
  actions: InvitationActions;
  askCancel: () => void;
}) {
  const reason = useId();
  const blocked = pending || ownerOnly;
  const why = ownerOnly ? m["team.invitations.ownerOnly"]() : m["team.invitations.busy"]();
  return (
    <span style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
      {blocked ? (
        <span id={reason} style={VISUALLY_HIDDEN}>
          {why}
        </span>
      ) : null}
      <Button
        size="sm"
        aria-disabled={blocked ? true : undefined}
        aria-describedby={blocked ? reason : undefined}
        aria-label={m["team.invitations.resendFor"]({ email: invitation.email })}
        onClick={() => {
          if (!blocked) actions.resend(invitation);
        }}
      >
        {m["team.invitations.resend"]()}
      </Button>
      <Button
        size="sm"
        aria-disabled={blocked ? true : undefined}
        aria-describedby={blocked ? reason : undefined}
        aria-label={m["team.invitations.cancelFor"]({ email: invitation.email })}
        onClick={() => {
          if (!blocked) askCancel();
        }}
      >
        {m["team.invitations.cancel"]()}
      </Button>
    </span>
  );
}

/** Canceling asks first: the link in the email stops working. */
function CancelDialog({
  m,
  invitation,
  onClose,
  onConfirm,
}: {
  m: Messages;
  invitation: Invitation | undefined;
  onClose: () => void;
  onConfirm: (invitation: Invitation) => void;
}) {
  const email = invitation?.email ?? "";
  return (
    <ConfirmDialog
      open={invitation !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={m["team.invitations.cancelTitle"]({ email })}
      description={m["team.invitations.cancelBody"]()}
      confirmLabel={m["team.invitations.cancelConfirm"]()}
      cancelLabel={m["team.invitations.cancelKeep"]()}
      tone="danger"
      onConfirm={() => {
        if (invitation) onConfirm(invitation);
        onClose();
      }}
    />
  );
}

/**
 * The follow-up of each invitation, from sending to arrival (board FinEquipeInvitations, FinEquipeSombre), with the
 * managers' two actions on those that are still to answer: resend and cancel.
 */
export function InvitationsView({
  m,
  team,
  actions,
  pending,
  onInvite,
}: {
  m: Messages;
  team: TeamData;
  actions: InvitationActions;
  /** A change is under way: the buttons wait for it, so two changes never cross. */
  pending: boolean;
  onInvite(): void;
}) {
  const { invitations } = team;
  const caller = team.members.find((member) => member.you);
  const [canceling, setCanceling] = useState<Invitation | undefined>(undefined);
  return (
    <>
      <Header
        title={m["team.invitations.title"]()}
        lead={m["team.invitations.lead"]()}
        m={m}
        onInvite={team.canManage ? onInvite : undefined}
      />
      {invitations.length === 0 ? (
        <EmptyInvitations m={m} />
      ) : (
        <>
          <div style={FRAME}>
            <table style={TABLE} aria-label={m["team.invitations.table"]()}>
              <thead>
                <tr style={HEAD_ROW}>
                  <th scope="col" style={TH}>
                    {m["team.invitations.address"]()}
                  </th>
                  <th scope="col" style={{ ...TH, inlineSize: 153 }}>
                    {m["team.invitations.role"]()}
                  </th>
                  <th scope="col" style={{ ...TH, inlineSize: 267 }}>
                    {m["team.invitations.status"]()}
                  </th>
                  <th scope="col" style={{ inlineSize: 176 }}>
                    <span style={VISUALLY_HIDDEN}>{m["team.members.actions"]()}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((invitation) => (
                  <tr key={invitation.id} style={ROW}>
                    <td style={{ ...TD, padding: "12px 16px" }}>
                      <span style={STACK}>
                        <span
                          style={{
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {invitation.email}
                        </span>
                        <span style={SUB}>
                          {invitation.invitedBy
                            ? m["team.invitations.by"]({ name: invitation.invitedBy })
                            : m["team.invitations.byUnknown"]()}
                        </span>
                      </span>
                    </td>
                    <td style={{ ...TD, padding: "12px 16px" }}>
                      {invitation.role ? m[`team.role.${invitation.role}`]() : ""}
                    </td>
                    <td style={{ ...TD, padding: "12px 16px" }}>
                      <Status m={m} invitation={invitation} />
                    </td>
                    <td style={{ ...TD, padding: "12px 12px" }}>
                      {team.canManage && invitation.status !== "accepted" ? (
                        <RowActions
                          m={m}
                          invitation={invitation}
                          pending={pending}
                          ownerOnly={invitation.role === "owner" && caller?.role !== "owner"}
                          actions={actions}
                          askCancel={() => setCanceling(invitation)}
                        />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={NOTE}>{m["team.invitations.note"]()}</p>
        </>
      )}
      <CancelDialog
        m={m}
        invitation={canceling}
        onClose={() => setCanceling(undefined)}
        onConfirm={actions.cancel}
      />
    </>
  );
}
