import { defineApp, defineModule } from "@koklo/kit";
import { privacy } from "./src/privacy.ts";

export { teamMessages } from "./src/messages.ts";

/**
 * The Team module (KO-301): the organization's people, their invitations and the roles, in a pink app on the
 * organization's desktop. It declares no operation of its own: `team.members`, `team.roles`, `team.changeRole`,
 * `team.removeMember` and the invitations (KO-302: `team.invite`, `team.resendInvitation`, `team.cancelInvitation`,
 * `team.proposeInvitations`) are the platform's, because they read and write the organization's members, which a module's
 * tables never reach (the permission is the core's `team.manage`). Its window is loaded lazily, so this manifest stays
 * readable by the API and the worker, which never load a screen.
 */
export const team = defineModule({
  id: "team",
  name: "Team",
  // Pink: the Team's color on the mockups (`#d6409f`).
  color: "#d6409f",
  spaces: ["product"],
  permissions: [],
  operations: [],
  // GDPR export and erasure (KO-027): the module keeps no table, the organization's members are the core's.
  privacy,
  apps: [
    defineApp({
      id: "team",
      title: "team.app.title",
      icon: "group",
      subtitle: "team.app.subtitle",
      // Held by the agency's roles, not by the client side (see `team.members`).
      permission: "team.members",
      routes: [
        { path: "/", load: () => import("./src/ui/app/team-screen.tsx") },
        { path: "/invitations", load: () => import("./src/ui/app/team-screen.tsx") },
        { path: "/roles", load: () => import("./src/ui/app/team-screen.tsx") },
      ],
      sidebar: [
        { id: "members", label: "team.sidebar.members", icon: "group", route: "/" },
        {
          id: "invitations",
          label: "team.sidebar.invitations",
          icon: "mail",
          route: "/invitations",
        },
        { id: "roles", label: "team.sidebar.roles", icon: "verified_user", route: "/roles" },
      ],
      // The organization's desktop, first of its dock (boards FinOrg*).
      desktop: { page: "organization", order: 1 },
    }),
  ],
});
