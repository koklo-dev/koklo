import { bindMessages } from "@koklo/kit";
import { type AppWindowProps, useModuleHost } from "@koklo/shell";
import { useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AssignableRole,
  type Invitation,
  type InvitationRow,
  type Member,
  sectionOfPath,
} from "../../domain/team.ts";
import { teamMessages } from "../../messages.ts";
import { InvitationsView } from "./invitations-view.tsx";
import { InviteDialog } from "./invite-dialog.tsx";
import { KokloPanel } from "./koklo-panel.tsx";
import type { Messages } from "./labels.ts";
import { MembersView } from "./members-view.tsx";
import { Failed, Loading } from "./parts.tsx";
import { RolesView } from "./roles-view.tsx";
import { PAGE, VISUALLY_HIDDEN } from "./styles.ts";
import { useRoles, useTeam } from "./use-team.ts";

/**
 * Changing the team through the platform's operations: what each change says once it is done, and what it says when it
 * fails (the server's own sentence, translated, when it gave one).
 */
function useActions(
  m: Messages,
  section: string,
  reload: () => void,
  /** Where focus goes once a member is removed: the row it was on is gone. */
  settleFocus: () => void,
) {
  const host = useModuleHost();
  const format = useFormat();
  // What the last change said, read out to screen readers; a failure is shown at the top of the window.
  const [said, setSaid] = useState("");
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  // A failure belongs to the page it happened on: another page of the sidebar starts clean.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `section` is the trigger
  useEffect(() => setFailure(""), [section]);
  const run = useCallback(
    async (
      operation: string,
      input: unknown,
      /** What it says once done; a function reads the platform's answer. */
      done: string | ((answer: never) => string),
      after: () => void,
    ) => {
      setFailure("");
      setPending(true);
      try {
        const answer = await host.call(operation, input);
        setSaid(typeof done === "string" ? done : done(answer as never));
        after();
      } catch (error) {
        setSaid("");
        setFailure(host.proposalErrorText(error) ?? m["team.error.failed"]());
      } finally {
        setPending(false);
      }
    },
    [host, m],
  );
  const actions = useMemo(
    () => ({
      changeRole: (member: Member, role: AssignableRole) =>
        run(
          "team.changeRole",
          { userId: member.id, role },
          m["team.members.changed"]({ name: member.name, role: m[`team.role.${role}`]() }),
          reload,
        ),
      remove: (member: Member) =>
        run(
          "team.removeMember",
          { userId: member.id },
          m["team.members.removed"]({ name: member.name }),
          () => {
            // She left: the window is about an organization she is no longer in, so the host sends her out (it
            // reloads who is signed in, and she lands on the organization picker or the first-sign-in screen).
            if (member.you && host.leftOrganization) return host.leftOrganization();
            reload();
            settleFocus();
          },
        ),
      resend: (invitation: Invitation) =>
        run(
          "team.resendInvitation",
          { invitationId: invitation.id },
          (answer: Invitation) =>
            m["team.invitations.resent"]({
              email: invitation.email,
              date: format.date(answer.expiresAt, { day: "numeric", month: "long" }),
            }),
          reload,
        ),
      cancel: (invitation: Invitation) =>
        run(
          "team.cancelInvitation",
          { invitationId: invitation.id },
          m["team.invitations.canceled"]({ email: invitation.email }),
          () => {
            reload();
            settleFocus();
          },
        ),
    }),
    [run, m, reload, settleFocus, host, format],
  );
  return { actions, said, setSaid, failure, pending };
}

/** The window of the Team app: members, invitations and roles, one page per sidebar entry, chosen by the path. */
export default function TeamScreen({ path, navigate }: AppWindowProps) {
  // The desktop sets the reader's locale for every window.
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(teamMessages, locale), [locale]);
  const section = sectionOfPath(path);
  const team = useTeam();
  const roles = useRoles();
  const page = useRef<HTMLElement>(null);
  const settleFocus = useCallback(() => page.current?.querySelector("h1")?.focus(), []);
  const { actions, said, setSaid, failure, pending } = useActions(
    m,
    section,
    team.reload,
    settleFocus,
  );
  // The form (with the people it opens with) and Koklo's panel: one of them at a time.
  const [form, setForm] = useState<readonly InvitationRow[] | undefined>(undefined);
  const [koklo, setKoklo] = useState(false);
  // Another page of the sidebar starts without Koklo's panel: it belongs to the page it was opened from.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `section` is the trigger
  useEffect(() => setKoklo(false), [section]);
  // After a send, focus goes to the title of the page the person is taken to, once that page is there.
  const settleAfterSend = useRef(false);
  const tellsInvitations = section === "invitations" && team.load.phase === "ready";
  useEffect(() => {
    if (!settleAfterSend.current || !tellsInvitations) return;
    settleAfterSend.current = false;
    settleFocus();
  }, [tellsInvitations, settleFocus]);
  const sent = (count: number) => {
    setForm(undefined);
    setKoklo(false);
    setSaid(m["team.invite.sent"]({ count }));
    team.reload();
    // The board takes the person to the follow-up of what they just sent.
    settleAfterSend.current = true;
    navigate("/invitations");
  };
  // Closing Koklo's panel gives focus back to the button that opened it.
  const backToKoklo = useRef(false);
  useEffect(() => {
    if (koklo || !backToKoklo.current) return;
    backToKoklo.current = false;
    page.current?.querySelector<HTMLElement>("[data-team-koklo]")?.focus();
  }, [koklo]);
  const closeKoklo = () => {
    backToKoklo.current = true;
    setKoklo(false);
  };
  const load = section === "roles" ? roles.load : team.load;
  const retry = section === "roles" ? roles.reload : team.reload;
  return (
    <section ref={page} style={PAGE}>
      {failure ? (
        <p role="alert" style={{ margin: 0, color: "var(--ko-red-text)" }}>
          {failure}
        </p>
      ) : null}
      <p role="status" style={VISUALLY_HIDDEN}>
        {said}
      </p>
      {load.phase === "failed" ? <Failed m={m} retry={retry} /> : null}
      {load.phase === "loading" ? <Loading m={m} roles={section === "roles"} /> : null}
      {section === "roles" && roles.load.phase === "ready" ? (
        <RolesView m={m} roles={roles.load.data.roles} />
      ) : null}
      {section === "invitations" && team.load.phase === "ready" ? (
        <InvitationsView
          m={m}
          team={team.load.data}
          actions={actions}
          pending={pending}
          onInvite={() => setForm([])}
        />
      ) : null}
      {section === "members" && team.load.phase === "ready" ? (
        <MembersView
          m={m}
          team={team.load.data}
          actions={actions}
          pending={pending}
          onInvite={() => setForm([])}
          onAskKoklo={() => setKoklo(true)}
        />
      ) : null}
      {section !== "roles" && team.load.phase === "ready" && team.load.data.canManage ? (
        <>
          <InviteDialog
            m={m}
            open={form !== undefined}
            team={team.load.data}
            start={form ?? []}
            onClose={() => setForm(undefined)}
            onSent={sent}
          />
          <KokloPanel
            m={m}
            open={koklo}
            onClose={closeKoklo}
            onEdit={(rows) => {
              setKoklo(false);
              setForm(rows);
            }}
            onSent={sent}
          />
        </>
      ) : null}
    </section>
  );
}
