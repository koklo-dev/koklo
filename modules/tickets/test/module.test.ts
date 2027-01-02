import {
  CORE_PERMISSIONS,
  createAccessPolicy,
  defineModule,
  manifestIssues,
  productSpace,
  SHIPPED_SPACE_TEMPLATES,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { TICKETS_APP, tickets } from "../koklo.module.ts";

const framing = defineModule({
  id: "framing",
  name: "Framing",
  color: "#334155",
  spaces: ["product"],
  permissions: ["framing.read"],
  operations: [],
});
const versions = defineModule({
  id: "versions",
  name: "Versions",
  color: "#d9363e",
  spaces: ["product", "client"],
  permissions: ["versions.read"],
  requires: ["framing"],
  operations: [],
});
const design = defineModule({
  id: "design",
  name: "Design",
  color: "#e11d48",
  spaces: ["product", "client"],
  permissions: ["design.read"],
  requires: ["framing"],
  operations: [],
});

const options = { corePermissions: CORE_PERMISSIONS, templates: SHIPPED_SPACE_TEMPLATES };

describe("the Tickets module (KO-901)", () => {
  it("is a valid manifest that needs Versions and the Design", () => {
    expect(manifestIssues([framing, versions, design, tickets], options)).toEqual([]);
    expect(
      manifestIssues([framing, versions, design, tickets], {
        ...options,
        enabled: ["framing", "versions", "tickets"],
      }),
    ).toContain("Module tickets requires design, which is disabled.");
  });

  it("opens an orange window with the ticket on the project's journey, its sidebar given by the screen", () => {
    const [app] = tickets.apps;
    expect(app).toMatchObject({
      id: TICKETS_APP,
      title: "tickets.app.title",
      subtitle: "tickets.app.subtitle",
      icon: "confirmation_number",
      color: "#e8590c",
      permission: "tickets.read",
      dynamicSidebar: true,
      pathInUrl: true,
      start: "/",
      desktop: { page: "journey", order: 5 },
    });
    expect(app?.sidebar).toEqual([]);
    expect(app?.routes.map((route) => route.path)).toEqual([
      "/",
      "/sprints",
      "/breakdown",
      "/agents",
      "/sprint/$sprint",
      "/ticket/$ticket",
      "/ticket/$ticket/compare",
    ]);
  });

  it("declares its eight tables, tickets.overview, the breakdown's, the sprints', the board's, the ticket's, the session's, the pull request's (KO-907) and the screen check's operations (KO-908)", () => {
    expect(tickets.tables?.map((table) => table.name)).toEqual([
      "tickets_breakdowns",
      "tickets_sprints",
      "tickets_tickets",
      "tickets_sessions",
      "tickets_session_steps",
      "tickets_pull_requests",
      "tickets_screen_checks",
      "tickets_screen_captures",
    ]);
    expect(
      tickets.operations.map((operation) => [operation.id, operation.permission, operation.effect]),
    ).toEqual([
      ["tickets.overview", "tickets.read", "read"],
      ["tickets.proposeBreakdown", "tickets.manage", "write"],
      ["tickets.breakdown", "tickets.read", "read"],
      ["tickets.create", "tickets.manage", "write"],
      ["tickets.sprints", "tickets.read", "read"],
      ["tickets.search", "tickets.read", "read"],
      ["tickets.sprint", "tickets.read", "read"],
      ["tickets.move", "tickets.manage", "write"],
      ["tickets.assign", "tickets.manage", "write"],
      ["tickets.block", "tickets.manage", "write"],
      ["tickets.unblock", "tickets.manage", "write"],
      ["tickets.ticket", "tickets.read", "read"],
      // A read for the person; the agent holding the ticket's session gets the reading noted in it (KO-1285).
      ["tickets.brief", "tickets.read", "write"],
      ["tickets.history", "tickets.read", "read"],
      ["tickets.mine", "tickets.read", "read"],
      ["tickets.take", "tickets.manage", "write"],
      ["tickets.report", "tickets.manage", "write"],
      ["tickets.endSession", "tickets.manage", "write"],
      ["tickets.session", "tickets.read", "read"],
      ["tickets.pullRequest", "tickets.read", "read"],
      ["tickets.linkPullRequest", "tickets.manage", "write"],
      ["tickets.reportTests", "tickets.manage", "write"],
      ["tickets.pushScreen", "tickets.manage", "write"],
      ["tickets.screenCheck", "tickets.read", "read"],
      ["tickets.requestFix", "tickets.manage", "write"],
      ["tickets.agentActivity", "tickets.read", "read"],
      // Her Avancement (KO-912): the client's only.
      ["tickets.progress", "tickets.clientRead", "read"],
      // The acceptance defects (KO-1007): made by acceptance.classify, read back by the Acceptance app.
      ["tickets.createDefect", "tickets.manage", "write"],
      ["tickets.defects", "tickets.read", "read"],
    ]);
    expect(Object.keys(tickets.events ?? {})).toEqual(["tickets.changed", "tickets.defectChanged"]);
  });

  it("keeps tickets.manage from the Designer, and everything but her Avancement from the client", () => {
    expect(productSpace.defaultModules).toContain("tickets");
    const policy = createAccessPolicy({ modules: [framing, versions, design, tickets] });
    const held = (template: string, role: string) =>
      policy
        .rolePermissions({ scope: "space", template, role })
        .filter((permission) => permission.startsWith("tickets."));
    expect(held("product", "developer")).toEqual(["tickets.read", "tickets.manage"]);
    expect(held("product", "designer")).toEqual(["tickets.read"]);
    expect(held("client", "client")).toEqual(["tickets.clientRead"]);
    expect(held("client", "viewer")).toEqual(["tickets.clientRead"]);
    expect(tickets.clientOnly).toEqual(["tickets.clientRead"]);
  });
});
