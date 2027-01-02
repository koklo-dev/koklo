import {
  CORE_PERMISSIONS,
  createAccessPolicy,
  defineModule,
  manifestIssues,
  SHIPPED_SPACE_TEMPLATES,
  z,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { ACCEPTANCE_APP, acceptance } from "../koklo.module.ts";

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
  permissions: ["versions.read", "versions.build"],
  requires: ["framing"],
  operations: [],
});
const tickets = defineModule({
  id: "tickets",
  name: "Tickets",
  color: "#e8590c",
  spaces: ["product", "client"],
  permissions: ["tickets.read", "tickets.manage"],
  requires: ["versions"],
  operations: [],
  events: {
    "tickets.defectChanged": z.object({
      returnId: z.uuid(),
      ticket: z.string(),
      done: z.boolean(),
    }),
  },
});

const options = { corePermissions: CORE_PERMISSIONS, templates: SHIPPED_SPACE_TEMPLATES };

describe("the Acceptance module (KO-1001)", () => {
  it("is a valid manifest that needs Versions and Tickets", () => {
    expect(manifestIssues([framing, versions, tickets, acceptance], options)).toEqual([]);
    expect(
      manifestIssues([framing, versions, tickets, acceptance], {
        ...options,
        enabled: ["framing", "versions", "acceptance"],
      }),
    ).toContain("Module acceptance requires tickets, which is disabled.");
  });

  it("opens a green window with the rocket on the project's journey, after Tickets", () => {
    const [app] = acceptance.apps;
    expect(app).toMatchObject({
      id: ACCEPTANCE_APP,
      title: "acceptance.app.title",
      subtitle: "acceptance.app.subtitle",
      icon: "rocket_launch",
      color: "#16a34a",
      permission: "acceptance.read",
      dynamicSidebar: true,
      pathInUrl: true,
      start: "/",
      desktop: { page: "journey", order: 6 },
    });
    expect(app?.sidebar).toEqual([]);
    expect(app?.routes.map((route) => route.path)).toEqual([
      "/",
      "/proposal",
      "/campaign",
      "/group/$group",
      "/feature/$feature",
      "/trial/$trial",
      "/returns",
      "/return/$return",
      "/notes",
      "/report",
    ]);
  });

  it("declares its tables, its operations and its events (KO-1002: propose, open, edit the trials; KO-1003: results; KO-1004: pages; KO-1005 and KO-1006: the client's trials and returns; KO-1007: classify; KO-1008: the release notes; KO-1009: the report; KO-1010: the signature; KO-1012: her desktop’s window; sprint 11: the signature Delivery reads)", () => {
    expect(acceptance.tables?.map((table) => table.name)).toEqual([
      "acceptance_campaigns",
      "acceptance_proposals",
      "acceptance_scenarios",
      "acceptance_trials",
      "acceptance_runs",
      "acceptance_returns",
      "acceptance_attachments",
      "acceptance_release_notes",
      "acceptance_reports",
    ]);
    expect(
      acceptance.operations.map((operation) => [
        operation.id,
        operation.permission,
        operation.effect,
      ]),
    ).toEqual([
      ["acceptance.overview", "acceptance.read", "read"],
      ["acceptance.proposeCampaign", "acceptance.manage", "write"],
      ["acceptance.proposal", "acceptance.read", "read"],
      ["acceptance.open", "acceptance.manage", "irreversible"],
      ["acceptance.addTrial", "acceptance.manage", "write"],
      ["acceptance.editTrial", "acceptance.manage", "write"],
      ["acceptance.removeTrial", "acceptance.manage", "write"],
      ["acceptance.reportRun", "acceptance.manage", "write"],
      ["acceptance.recordResult", "acceptance.manage", "write"],
      ["acceptance.group", "acceptance.read", "read"],
      ["acceptance.feature", "acceptance.read", "read"],
      ["acceptance.search", "acceptance.read", "read"],
      ["acceptance.trials", "acceptance.clientRead", "read"],
      ["acceptance.markWorks", "acceptance.clientTry", "write"],
      ["acceptance.trial", "acceptance.read", "read"],
      ["acceptance.sendReturn", "acceptance.clientTry", "irreversible"],
      ["acceptance.returns", "acceptance.read", "read"],
      ["acceptance.return", "acceptance.read", "read"],
      ["acceptance.addReturn", "acceptance.comment", "write"],
      ["acceptance.proposeClass", "acceptance.manage", "write"],
      ["acceptance.classify", "acceptance.manage", "write"],
      ["acceptance.writeNotes", "acceptance.manage", "write"],
      ["acceptance.editNotes", "acceptance.manage", "write"],
      ["acceptance.notes", "acceptance.read", "read"],
      ["acceptance.clientNotes", "acceptance.clientRead", "read"],
      ["acceptance.report", "acceptance.read", "read"],
      ["acceptance.sendReport", "acceptance.manage", "irreversible"],
      ["acceptance.withdrawReport", "acceptance.manage", "write"],
      ["acceptance.clientReport", "acceptance.clientRead", "read"],
      ["acceptance.sign", "acceptance.sign", "irreversible"],
      ["acceptance.clientWindow", "acceptance.clientRead", "read"],
      ["acceptance.signed", "acceptance.read", "read"],
    ]);
    // Her reserves become minor defects' tickets, made by the Tickets module (KO-1010).
    expect(Object.keys(acceptance.events ?? {})).toEqual([
      "acceptance.changed",
      "acceptance.reservesSigned",
    ]);
    // A defect's ticket done closes its return (KO-1007).
    expect(acceptance.subscriptions?.map((subscription) => subscription.event)).toEqual([
      "tickets.defectChanged",
    ]);
  });

  it("gives the client her Vos essais, in place of the coming-up app, from the acceptance stage (KO-1005)", () => {
    const client = acceptance.apps[0]?.client;
    expect(client).toMatchObject({
      title: "acceptance.client.title",
      subtitle: "acceptance.client.subtitle",
      icon: "rocket_launch",
      permission: "acceptance.clientRead",
      stage: "acceptance",
      dynamicSidebar: true,
    });
    expect(client?.routes.map((route) => route.path)).toEqual([
      "/",
      "/group/$group",
      "/group/$group/$trial",
      "/report",
      "/report/declined",
    ]);
    expect(
      acceptance.operations.filter((operation) => operation.humanOnly).map((op) => op.id),
    ).toEqual(["acceptance.markWorks", "acceptance.sendReturn", "acceptance.sign"]);
  });

  it("gives read and comment to the agency, manage to all but the Designer, the client's verbs to the client only", () => {
    const policy = createAccessPolicy({
      ...options,
      modules: [framing, versions, tickets, acceptance],
    });
    const of = (template: string, role: string) =>
      policy
        .rolePermissions({ scope: "space", template, role })
        .filter((permission) => permission.startsWith("acceptance."))
        .sort();
    const owner = policy
      .rolePermissions({ scope: "organization", role: "owner" })
      .filter((permission) => permission.startsWith("acceptance."))
      .sort();
    expect(owner).toEqual(["acceptance.comment", "acceptance.manage", "acceptance.read"]);
    expect(of("product", "developer")).toEqual([
      "acceptance.comment",
      "acceptance.manage",
      "acceptance.read",
    ]);
    expect(of("product", "designer")).toEqual(["acceptance.comment", "acceptance.read"]);
    expect(of("client", "client")).toEqual([
      "acceptance.clientRead",
      "acceptance.clientTry",
      "acceptance.sign",
    ]);
    expect(of("client", "viewer")).toEqual(["acceptance.clientRead"]);
  });
});
