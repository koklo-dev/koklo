import {
  CORE_PERMISSIONS,
  clientSpace,
  defineModule,
  manifestIssues,
  permissionsOfRole,
  productSpace,
  SHIPPED_SPACE_TEMPLATES,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { TECHNICAL_APP, technical, technicalRuns } from "../koklo.module.ts";

const framing = defineModule({
  id: "framing",
  name: "Framing",
  color: "#334155",
  spaces: ["product"],
  permissions: ["framing.read"],
  operations: [],
});

const options = { corePermissions: CORE_PERMISSIONS, templates: SHIPPED_SPACE_TEMPLATES };

describe("the Technical module (KO-1308)", () => {
  it("is a valid manifest that needs the Framing", () => {
    expect(manifestIssues([framing, technical], options)).toEqual([]);
    expect(manifestIssues([framing, technical], { ...options, enabled: ["technical"] })).toContain(
      "Module technical requires framing, which is disabled.",
    );
  });

  it("serves the engine's operations, Koklo's proposal and the summary's with its three permissions", () => {
    const ids = technical.operations.map((operation) => operation.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "technical.overview",
        "technical.groups",
        "technical.items",
        "technical.item",
        "technical.createItem",
        "technical.updateItem",
        "technical.deleteItem",
        "technical.createGroup",
        "technical.diff",
        "technical.framingState",
        "technical.propose",
        "technical.proposal",
        "technical.summary",
        "technical.writeSummary",
        "technical.updateSummary",
        "technical.clientSummary",
        "technical.contract",
        "technical.operationsFor",
      ]),
    );
    expect(technical.permissions).toEqual([
      "technical.read",
      "technical.write",
      "technical.clientRead",
    ]);
    const read = technical.operations.filter((operation) => operation.effect === "read");
    expect(
      read.filter((operation) => operation.permission !== "technical.read").map((op) => op.id),
    ).toEqual(["technical.clientSummary"]);
    expect(technical.entities.map((entity) => entity.kind)).toEqual([
      "technical.group",
      "technical.choice",
      "technical.operation",
      "technical.requirement",
      "technical.environment",
      "technical.summary",
    ]);
    expect(technical.framing).toMatchObject({
      deliverable: "technical",
      state: "technical.framingState",
    });
    expect(technical.review).toMatchObject({ deliverable: "technical" });
    expect(technical.tables).toContain(technicalRuns);
    expect(technicalRuns.name).toBe("technical_runs");
    // Marie validates nothing in the Technical deliverable: her signature of the version covers it.
    expect("validation" in technical).toBe(false);
  });

  it("is in the product space and the client's, where she holds only the summary's read", () => {
    expect(productSpace.defaultModules).toContain("technical");
    expect(clientSpace.defaultModules).toContain("technical");
    for (const role of clientSpace.roles) {
      expect(permissionsOfRole(role, technical.permissions), role.id).toEqual([
        "technical.clientRead",
      ]);
    }
    for (const role of productSpace.roles) {
      expect(permissionsOfRole(role, technical.permissions), role.id).toEqual(
        expect.arrayContaining(["technical.read", "technical.write"]),
      );
    }
  });

  it("joins her Votre projet under the agency's group, with nothing to validate", () => {
    const [app] = technical.apps;
    expect(app?.clientGroup).toMatchObject({
      joins: "idea",
      label: "technical.client.group",
      stage: "validation",
      permission: "technical.clientRead",
    });
    expect(app?.clientGroup?.routes.map((route) => route.path)).toEqual([
      "/technical",
      "/technical/document",
      "/technical/document/$section/$item",
    ]);
    expect(app?.clientGroup && "attention" in app.clientGroup).toBe(false);
  });

  it("opens the Technical look of its tile, its sidebar given by the window, off the desktop", () => {
    const [app] = technical.apps;
    expect(app).toMatchObject({
      id: TECHNICAL_APP,
      title: "technical.app.title",
      subtitle: "technical.app.subtitle",
      icon: "terminal",
      color: "#262a33",
      permission: "technical.read",
      dynamicSidebar: true,
      desktop: { page: "hidden" },
    });
    expect(app?.routes.map((route) => route.path)).toEqual([
      "/",
      "/$section",
      "/$section/$group",
      "/$section/$group/$item",
    ]);
    expect(technical.requires).toEqual(["framing"]);
  });
});
