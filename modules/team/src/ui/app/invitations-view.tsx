import { Icon, useFormat } from "@koklo/ui";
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

/**
 * The follow-up of each invitation, from sending to arrival (board FinEquipeInvitations, FinEquipeSombre). It only
 * reads: sending, resending and canceling come with KO-302.
 */
export function InvitationsView({ m, team }: { m: Messages; team: TeamData }) {
  const { invitations } = team;
  return (
    <>
      <Header
        title={m["team.invitations.title"]()}
        lead={m["team.invitations.lead"]()}
        m={m}
        invite={team.canManage}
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
                  <th scope="col" style={{ ...TH, inlineSize: 140 }}>
                    {m["team.invitations.role"]()}
                  </th>
                  <th scope="col" style={{ ...TH, inlineSize: 250 }}>
                    {m["team.invitations.status"]()}
                  </th>
                  <th scope="col" style={{ inlineSize: 24 }}>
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
                    <td style={TD} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={NOTE}>{m["team.invitations.note"]()}</p>
        </>
      )}
    </>
  );
}
