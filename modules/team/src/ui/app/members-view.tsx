import {
  Button,
  ConfirmDialog,
  Icon,
  IconButton,
  Menu,
  type MenuEntry,
  useFormat,
} from "@koklo/ui";
import { useState } from "react";
import { canActOn, isAlone, type Member, rolesToOffer, type TeamData } from "../../domain/team.ts";
import { Header } from "./header.tsx";
import type { Messages } from "./labels.ts";
import { Avatar } from "./parts.tsx";
import { FRAME, HEAD_ROW, ROW, STACK, SUB, TABLE, TD, TH, VISUALLY_HIDDEN } from "./styles.ts";

export interface MemberActions {
  changeRole(member: Member, role: "owner" | "admin" | "dev" | "designer"): void;
  remove(member: Member): void;
}

/** The call that replaces the list when the person is alone (board FinEquipeSeule). */
function Alone({ m, onAskKoklo }: { m: Messages; onAskKoklo(): void }) {
  return (
    <section
      aria-label={m["team.alone.title"]()}
      style={{
        display: "flex",
        gap: 20,
        alignItems: "center",
        padding: 24,
        border: "1px solid var(--ko-border)",
        borderRadius: 20,
        background: "var(--ko-chip)",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          flex: "0 0 auto",
          inlineSize: 56,
          blockSize: 56,
          borderRadius: 16,
          background: "var(--ko-raised)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: "inset 0 0 0 1px var(--ko-border)",
        }}
      >
        <Icon name="group_add" size={28} />
      </span>
      <div style={{ flex: 1, minInlineSize: 0 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{m["team.alone.title"]()}</h2>
        <p style={{ margin: "2px 0 0", color: "var(--ko-muted)" }}>{m["team.alone.body"]()}</p>
      </div>
      <Button
        variant="quiet"
        data-team-koklo=""
        style={{ color: "var(--ko-koklo-text)" }}
        onClick={onAskKoklo}
      >
        <Icon name="auto_awesome" size={18} />
        {m["team.members.askKoklo"]()}
      </Button>
    </section>
  );
}

/** What the "more" menu of a member offers: the roles they can be given, and removing them (or leaving). */
function entriesOf(
  m: Messages,
  member: Member,
  caller: Member | undefined,
  canManage: boolean,
  actions: MemberActions,
  askRemove: () => void,
): MenuEntry[] {
  // Anyone of the agency may leave; the roles are for the managers.
  const roles: MenuEntry[] = (canManage ? rolesToOffer(member, caller) : []).map((role) => ({
    id: `role-${role}`,
    label: m["team.members.changeTo"]({ role: m[`team.role.${role}`]() }),
    onSelect: () => actions.changeRole(member, role),
  }));
  return [
    ...roles,
    ...(roles.length > 0 ? [{ kind: "separator" as const, id: "separator" }] : []),
    {
      id: "remove",
      label: member.you ? m["team.members.leave"]() : m["team.members.remove"](),
      tone: "danger" as const,
      onSelect: askRemove,
    },
  ];
}

/** "il y a 2 min" starts a cell as "Il y a 2 min". */
const upperFirst = (text: string, locale: string) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/** One line of the table: the person, their role, where they work, when they came, and what can be done. */
function MemberRow({
  m,
  member,
  caller,
  canManage,
  pending,
  actions,
  askRemove,
}: {
  m: Messages;
  member: Member;
  caller: Member | undefined;
  canManage: boolean;
  pending: boolean;
  actions: MemberActions;
  askRemove: () => void;
}) {
  const format = useFormat();
  const seen = member.you
    ? m["team.members.you"]()
    : member.lastSeenAt
      ? upperFirst(format.relative(member.lastSeenAt, { style: "short" }), format.locale)
      : m["team.members.neverSeen"]();
  return (
    <tr style={ROW}>
      <td style={TD}>
        <span style={{ display: "flex", alignItems: "center", gap: 12, minInlineSize: 0 }}>
          <Avatar name={member.name} />
          <span style={STACK}>
            <span style={{ fontWeight: 600 }}>{member.name}</span>
            <span
              style={{ ...SUB, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
            >
              {member.email}
            </span>
          </span>
        </span>
      </td>
      <td style={TD}>{m[`team.role.${member.role}`]()}</td>
      {/* Every person of the agency works on every project today: the board (FinEquipeMembres) shows the same "all
          projects" text on each row, so the cell follows it until members can be limited to a space. */}
      <td style={{ ...TD, color: "var(--ko-muted)" }}>{m["team.members.allProjects"]()}</td>
      <td style={{ ...TD, ...SUB }}>{seen}</td>
      <td style={{ ...TD, padding: "10px 8px" }}>
        {(canManage && canActOn(member, caller)) || member.you ? (
          <Menu
            align="end"
            entries={entriesOf(m, member, caller, canManage, actions, askRemove)}
            trigger={
              <IconButton
                label={m["team.members.actionsFor"]({ name: member.name })}
                icon="more_horiz"
                disabled={pending}
                aria-busy={pending}
              />
            }
          />
        ) : null}
      </td>
    </tr>
  );
}

/** Removing someone, or leaving, asks first: it cannot be undone from here. */
function RemoveDialog({
  m,
  member,
  onClose,
  onConfirm,
}: {
  m: Messages;
  member: Member | undefined;
  onClose: () => void;
  onConfirm: (member: Member) => void;
}) {
  const name = member?.name ?? "";
  const leaving = member?.you === true;
  return (
    <ConfirmDialog
      open={member !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={leaving ? m["team.members.leaveTitle"]() : m["team.members.removeTitle"]({ name })}
      description={leaving ? m["team.members.leaveBody"]() : m["team.members.removeBody"]({ name })}
      confirmLabel={
        leaving ? m["team.members.leaveConfirm"]() : m["team.members.removeConfirm"]({ name })
      }
      cancelLabel={m["team.members.cancel"]()}
      tone="danger"
      onConfirm={() => {
        if (member) onConfirm(member);
        onClose();
      }}
    />
  );
}

/** "3 personnes, 2 invitations en attente.", "4 personnes, toutes arrivées." or the lead of a team of one. */
function leadOf(m: Messages, team: TeamData): string {
  const count = team.members.length;
  if (isAlone(team.members)) return m["team.members.leadAlone"]();
  const waiting = team.invitations.filter((invitation) => invitation.status === "pending").length;
  return waiting > 0
    ? m["team.members.leadWaiting"]({ count, waiting })
    : m["team.members.leadAll"]({ count });
}

const COLUMNS = [
  { key: "team.members.person", width: undefined },
  { key: "team.members.role", width: 150 },
  { key: "team.members.projects", width: 150 },
  { key: "team.members.activity", width: 130 },
] as const;

export function MembersView({
  m,
  team,
  actions,
  pending,
  onInvite,
  onAskKoklo,
}: {
  m: Messages;
  team: TeamData;
  actions: MemberActions;
  /** A change is under way: the menus wait for it, so two changes never cross. */
  pending: boolean;
  onInvite(): void;
  onAskKoklo(): void;
}) {
  const [removing, setRemoving] = useState<Member | undefined>(undefined);
  const { members, canManage } = team;
  const caller = members.find((member) => member.you);
  return (
    <>
      <Header
        title={m["team.members.title"]()}
        lead={leadOf(m, team)}
        m={m}
        onInvite={canManage ? onInvite : undefined}
      />
      {isAlone(members) && canManage ? <Alone m={m} onAskKoklo={onAskKoklo} /> : null}
      {members.length === 0 ? null : (
        <div style={FRAME}>
          <table style={TABLE} aria-label={m["team.members.table"]()}>
            <thead>
              <tr style={HEAD_ROW}>
                {COLUMNS.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    style={column.width ? { ...TH, inlineSize: column.width } : TH}
                  >
                    {m[column.key]()}
                  </th>
                ))}
                <th scope="col" style={{ inlineSize: 56 }}>
                  <span style={VISUALLY_HIDDEN}>{m["team.members.actions"]()}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <MemberRow
                  key={member.id}
                  m={m}
                  member={member}
                  caller={caller}
                  canManage={canManage}
                  pending={pending}
                  actions={actions}
                  askRemove={() => setRemoving(member)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <RemoveDialog
        m={m}
        member={removing}
        onClose={() => setRemoving(undefined)}
        onConfirm={actions.remove}
      />
    </>
  );
}
