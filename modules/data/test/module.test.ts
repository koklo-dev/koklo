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
import { DATA_APP, data } from "../koklo.module.ts";

const framing = defineModule({
  id: "framing",
  name: "Framing",
  color: "#334155",
  spaces: ["product"],
  permissions: ["framing.read"],
  operations: [],
});

const options = { corePermissions: CORE_PERMISSIONS, templates: SHIPPED_SPACE_TEMPLATES };

describe("the Data module (KO-1304)", () => {
  it("is a valid manifest that needs the Framing", () => {
    expect(manifestIssues([framing, data], options)).toEqual([]);
    expect(manifestIssues([framing, data], { ...options, enabled: ["data"] })).toContain(
      "Module data requires framing, which is disabled.",
    );
  });

  it("serves the engine's operations, the diagram and fieldsFor with data.read and data.write", () => {
    const ids = data.operations.map((operation) => operation.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "data.overview",
        "data.items",
        "data.item",
        "data.createItem",
        "data.updateItem",
        "data.deleteItem",
        "data.createGroup",
        "data.diff",
        "data.framingState",
        "data.diagram",
        "data.fieldsFor",
      ]),
    );
    expect(data.permissions).toEqual(["data.read", "data.write", "data.clientRead"]);
    const read = data.operations.filter((operation) => operation.effect === "read");
    // The client's summary is the only read with the client's permission (KO-1307).
    expect(
      read.filter((operation) => operation.permission !== "data.read").map((op) => op.id),
    ).toEqual(["data.clientSummary"]);
    expect(data.entities.map((entity) => entity.kind)).toEqual([
      "data.group",
      "data.table",
      "data.sample",
      "data.summary",
    ]);
    expect(data.framing).toMatchObject({ deliverable: "data", state: "data.framingState" });
    expect(data.review).toMatchObject({ deliverable: "data" });
    // Marie validates nothing in the Data deliverable: her signature of the version covers it.
    expect("validation" in data).toBe(false);
  });

  it("is in the product space and the client's, where she holds only the summary's read (KO-1307)", () => {
    expect(productSpace.defaultModules).toContain("data");
    expect(clientSpace.defaultModules).toContain("data");
    for (const role of clientSpace.roles) {
      expect(permissionsOfRole(role, data.permissions), role.id).toEqual(["data.clientRead"]);
    }
  });

  it("joins her Votre projet under the agency's group, with nothing to validate (KO-1307)", () => {
    const [app] = data.apps;
    expect(app?.clientGroup).toMatchObject({
      joins: "idea",
      label: "data.client.group",
      stage: "validation",
      permission: "data.clientRead",
    });
    expect(app?.clientGroup?.routes.map((route) => route.path)).toEqual([
      "/data",
      "/data/document",
      "/data/document/$section/$item",
    ]);
    expect(app?.clientGroup && "attention" in app.clientGroup).toBe(false);
  });

  it("opens the rust window of the Data tile, its sidebar given by the window, off the desktop", () => {
    const [app] = data.apps;
    expect(app).toMatchObject({
      id: DATA_APP,
      title: "data.app.title",
      subtitle: "data.app.subtitle",
      icon: "database",
      color: "#c2410c",
      permission: "data.read",
      dynamicSidebar: true,
      desktop: { page: "hidden" },
    });
    expect(app?.routes.map((route) => route.path)).toEqual([
      "/",
      "/$section",
      "/$section/$group",
      "/$section/$group/$item",
    ]);
    expect(data.requires).toEqual(["framing"]);
  });
});
