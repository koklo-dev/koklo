import { bindMessages } from "@koklo/kit";
import { type AppWindowProps, useModuleHost } from "@koklo/shell";
import { useFormat } from "@koklo/ui";
import { useCallback, useMemo, useState } from "react";
import { type AssignableRole, type Member, sectionOfPath } from "../../domain/team.ts";
import { teamMessages } from "../../messages.ts";
import { InvitationsView } from "./invitations-view.tsx";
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
function useActions(m: Messages, reload: () => void) {
  const host = useModuleHost();
  // What the last change said, read out to screen readers; a failure is shown at the top of the window.
  const [said, setSaid] = useState("");
  const [failure, setFailure] = useState("");
  const run = useCallback(
    async (operation: string, input: unknown, done: string) => {
      setFailure("");
      try {
        await host.call(operation, input);
        setSaid(done);
        reload();
      } catch (error) {
        setSaid("");
        setFailure(host.proposalErrorText(error) ?? m["team.error.failed"]());
      }
    },
    [host, m, reload],
  );
  const actions = useMemo(
    () => ({
      changeRole: (member: Member, role: AssignableRole) =>
        run(
          "team.changeRole",
          { userId: member.id, role },
          m["team.members.changed"]({ name: member.name, role: m[`team.role.${role}`]() }),
        ),
      remove: (member: Member) =>
        run(
          "team.removeMember",
          { userId: member.id },
          m["team.members.removed"]({ name: member.name }),
        ),
    }),
    [run, m],
  );
  return { actions, said, failure };
}

/** The window of the Team app: members, invitations and roles, one page per sidebar entry, chosen by the path. */
export default function TeamScreen({ path }: AppWindowProps) {
  // The desktop sets the reader's locale for every window.
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(teamMessages, locale), [locale]);
  const section = sectionOfPath(path);
  const team = useTeam();
  const roles = useRoles();
  const { actions, said, failure } = useActions(m, team.reload);
  const load = section === "roles" ? roles.load : team.load;
  const retry = section === "roles" ? roles.reload : team.reload;
  return (
    <section style={PAGE}>
      {failure ? (
        <p role="alert" style={{ margin: 0, color: "var(--ko-red-text)" }}>
          {failure}
        </p>
      ) : null}
      <p role="status" style={VISUALLY_HIDDEN}>
        {said}
      </p>
      {load.phase === "failed" ? <Failed m={m} retry={retry} /> : null}
      {load.phase === "loading" ? <Loading m={m} /> : null}
      {section === "roles" && roles.load.phase === "ready" ? (
        <RolesView m={m} roles={roles.load.data.roles} />
      ) : null}
      {section === "invitations" && team.load.phase === "ready" ? (
        <InvitationsView m={m} team={team.load.data} />
      ) : null}
      {section === "members" && team.load.phase === "ready" ? (
        <MembersView m={m} team={team.load.data} actions={actions} />
      ) : null}
    </section>
  );
}
