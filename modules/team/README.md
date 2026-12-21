# Team

The Team app (KO-301): the organization's members, their invitations and the roles, in a pink app on the
organization's desktop. See [Create a module](../../docs/guides/create-a-module.md).

It declares no operation: `team.members`, `team.roles`, `team.changeRole`, `team.removeMember` and the invitations
(`team.invite`, `team.resendInvitation`, `team.cancelInvitation`, `team.proposeInvitations`, KO-302) are the platform's
(`core/platform/src/core-operations.ts`, `apps/api/src/operations/team.ts`, `apps/api/src/operations/team-invitations.ts`) because the members are core data. The
permission to change the team is the core's `team.manage` (Owner and Admin); anyone of the agency may remove
themself (leave), the last Owner excepted.

| Path              | What                                                                               |
| ----------------- | ---------------------------------------------------------------------------------- |
| `koklo.module.ts` | The manifest: the app (Members, Invitations, Roles) on the organization's desktop. |
| `src/domain/`     | Pure rules of the screen: sections, who can act on whom.                           |
| `src/ui/app/`     | The window: one view per page.                                                     |
| `src/messages/`   | `fr.json` (reference) and `en.json`, keys `team.area.meaning`.                     |
| `test/`           | Domain, manifest and catalog tests.                                                |
