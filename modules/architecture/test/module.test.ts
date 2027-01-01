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
import { ARCHITECTURE_APP, architecture, architectureRuns } from "../koklo.module.ts";

const framing = defineModule({
  id: "framing",
  name: "Framing",
  color: "#334155",
  spaces: ["product"],
  permissions: ["framing.read"],
  operations: [],
});

const options = { corePermissions: CORE_PERMISSIONS, templates: SHIPPED_SPACE_TEMPLATES };

describe("the Architecture module (KO-1310)", () => {
  it("is a valid manifest that needs the Framing", () => {
    expect(manifestIssues([framing, architecture], options)).toEqual([]);
    expect(
      manifestIssues([framing, architecture], { ...options, enabled: ["architecture"] }),
    ).toContain("Module architecture requires framing, which is disabled.");
  });

  it("serves the engine's operations, Koklo's proposal and the summary's with its three permissions", () => {
    const ids = architecture.operations.map((operation) => operation.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "architecture.overview",
        "architecture.groups",
        "architecture.items",
        "architecture.item",
        "architecture.createItem",
        "architecture.updateItem",
        "architecture.deleteItem",
        "architecture.createGroup",
        "architecture.diff",
        "architecture.framingState",
        "architecture.propose",
        "architecture.proposal",
        "architecture.summary",
        "architecture.writeSummary",
        "architecture.updateSummary",
        "architecture.clientSummary",
        "architecture.schema",
      ]),
    );
    expect(architecture.permissions).toEqual([
      "architecture.read",
      "architecture.write",
      "architecture.clientRead",
    ]);
    const read = architecture.operations.filter((operation) => operation.effect === "read");
    expect(
      read.filter((operation) => operation.permission !== "architecture.read").map((op) => op.id),
    ).toEqual(["architecture.clientSummary"]);
    expect(architecture.entities.map((entity) => entity.kind)).toEqual([
      "architecture.group",
      "architecture.component",
      "architecture.adr",
      "architecture.flow",
      "architecture.summary",
    ]);
    expect(architecture.framing).toMatchObject({
      deliverable: "architecture",
      state: "architecture.framingState",
    });
    expect(architecture.review).toMatchObject({ deliverable: "architecture" });
    expect(architecture.tables).toContain(architectureRuns);
    expect(architectureRuns.name).toBe("architecture_runs");
    // Marie validates nothing in the Architecture deliverable: her signature of the version covers it.
    expect("validation" in architecture).toBe(false);
  });

  it("is in the product space and the client's, where she holds only the summary's read", () => {
    expect(productSpace.defaultModules).toContain("architecture");
    expect(clientSpace.defaultModules).toContain("architecture");
    for (const role of clientSpace.roles) {
      expect(permissionsOfRole(role, architecture.permissions), role.id).toEqual([
        "architecture.clientRead",
      ]);
    }
    for (const role of productSpace.roles) {
      expect(permissionsOfRole(role, architecture.permissions), role.id).toEqual(
        expect.arrayContaining(["architecture.read", "architecture.write"]),
      );
    }
  });

  it("joins her Votre projet under the agency's group, with nothing to validate", () => {
    const [app] = architecture.apps;
    expect(app?.clientGroup).toMatchObject({
      joins: "idea",
      label: "architecture.client.group",
      stage: "validation",
      permission: "architecture.clientRead",
    });
    expect(app?.clientGroup?.routes.map((route) => route.path)).toEqual([
      "/architecture",
      "/architecture/document",
      "/architecture/document/$section/$item",
    ]);
    expect(app?.clientGroup && "attention" in app.clientGroup).toBe(false);
  });

  it("opens the Architecture look of its tile, its sidebar given by the window, off the desktop", () => {
    const [app] = architecture.apps;
    expect(app).toMatchObject({
      id: ARCHITECTURE_APP,
      title: "architecture.app.title",
      subtitle: "architecture.app.subtitle",
      icon: "account_tree",
      color: "#3f4a5a",
      permission: "architecture.read",
      dynamicSidebar: true,
      desktop: { page: "hidden" },
    });
    expect(app?.routes.map((route) => route.path)).toEqual([
      "/",
      "/$section",
      "/$section/$group",
      "/$section/$group/$item",
    ]);
    expect(architecture.requires).toEqual(["framing"]);
  });
});
