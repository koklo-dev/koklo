import {
  CORE_PERMISSIONS,
  defineModule,
  defineSeed,
  manifestIssues,
  SHIPPED_SPACE_TEMPLATES,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { MOCKUP_KIND, mockups } from "../koklo.module.ts";

const framing = defineModule({
  id: "framing",
  name: "Framing",
  color: "#334155",
  spaces: ["product"],
  permissions: ["framing.read"],
  operations: [],
});
const design = defineModule({
  id: "design",
  name: "Design",
  color: "#e11d48",
  spaces: ["product", "client"],
  permissions: ["design.read", "design.write", "design.validate"],
  requires: ["framing"],
  operations: [],
  // The states the Mockups' demo starts from (KO-802, KO-808, KO-811).
  seed: defineSeed({
    states: [
      { name: "design-overview", summary: "Board FinDesign.", run: async () => undefined },
      { name: "design-marie-ecrans", summary: "Board FinMarieEcrans.", run: async () => undefined },
      {
        name: "design-marie-ecran-valide",
        summary: "Board FinMarieEcranValide.",
        run: async () => undefined,
      },
    ],
  }),
});

const options = { corePermissions: CORE_PERMISSIONS, templates: SHIPPED_SPACE_TEMPLATES };

describe("the Mockups module (KO-801)", () => {
  it("is a valid manifest that needs the Design", () => {
    expect(manifestIssues([framing, design, mockups], options)).toEqual([]);
    expect(
      manifestIssues([framing, design, mockups], { ...options, enabled: ["framing", "mockups"] }),
    ).toContain("Module mockups requires design, which is disabled.");
  });

  it("opens a dark slate window with the pen, its sidebar given by the screen, off the desktop", () => {
    const [app] = mockups.apps;
    expect(app).toMatchObject({
      id: "mockups",
      title: "mockups.app.title",
      subtitle: "mockups.app.subtitle",
      icon: "draw",
      color: "#1e293b",
      permission: "design.read",
      dynamicSidebar: true,
      pathInUrl: true,
      desktop: { page: "hidden" },
    });
    expect(app?.sidebar).toEqual([]);
    expect(app?.routes.map((route) => route.path)).toEqual(["/", "/screen/$screen"]);
  });

  it("declares the mockup kinds, its two tables and acts with the Design's permissions", () => {
    expect(mockups.entities).toEqual([{ kind: MOCKUP_KIND }, { kind: "mockups.document" }]);
    expect(MOCKUP_KIND).toBe("mockups.mockup");
    expect(mockups.tables?.map((table) => table.name)).toEqual([
      "mockups_drawings",
      "mockups_comments",
    ]);
    expect(
      mockups.operations.map((operation) => [operation.id, operation.permission, operation.effect]),
    ).toEqual([
      ["mockups.screens", "design.read", "read"],
      ["mockups.mockup", "design.read", "read"],
      ["mockups.compare", "design.read", "read"],
      ["mockups.check", "design.read", "read"],
      ["mockups.startDrawing", "design.write", "write"],
      ["mockups.abandonDrawing", "design.write", "write"],
      ["mockups.reportDrawing", "design.write", "write"],
      ["mockups.drawings", "design.read", "read"],
      ["mockups.push", "design.write", "write"],
      ["mockups.instructions", "design.read", "read"],
      ["mockups.draw", "design.write", "write"],
      // KO-806: sending a screen tells the client, so a person confirms it when an agent asks.
      ["mockups.sendToClient", "design.write", "irreversible"],
      ["mockups.retouch", "design.write", "write"],
      ["mockups.askRetouch", "design.write", "write"],
      // KO-808: Marie's read of a screen sent to her, and her answer, which tells the team.
      ["mockups.clientScreen", "design.read", "read"],
      ["mockups.validate", "design.validate", "irreversible"],
      ["mockups.requestChange", "design.validate", "irreversible"],
      // KO-809: her pinned words, read by both sides, pinned by her, answered and resolved by the team.
      ["mockups.comments", "design.read", "read"],
      ["mockups.comment", "design.validate", "write"],
      ["mockups.reply", "design.write", "write"],
      ["mockups.resolveComment", "design.write", "write"],
    ]);
    // Koklo writes the drawing with the organization's AI (KO-805): the platform hands it the agent.
    expect(mockups.operations.find((operation) => operation.id === "mockups.draw")?.asksKoklo).toBe(
      true,
    );
  });
});
