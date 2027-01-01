import {
  CORE_PERMISSIONS,
  defineModule,
  manifestIssues,
  SHIPPED_SPACE_TEMPLATES,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { DESIGN_KINDS, design } from "../koklo.module.ts";
import { LOGO_MAX_LENGTH, Logo, setLogo } from "../src/operations/logo.ts";

const framing = defineModule({
  id: "framing",
  name: "Framing",
  color: "#334155",
  spaces: ["product"],
  permissions: ["framing.read"],
  operations: [],
});

const options = { corePermissions: CORE_PERMISSIONS, templates: SHIPPED_SPACE_TEMPLATES };

describe("the Design module (KO-701)", () => {
  it("is a valid manifest that needs the framing", () => {
    expect(manifestIssues([framing, design], options)).toEqual([]);
    expect(manifestIssues([framing, design], { ...options, enabled: ["design"] })).toEqual([
      "Module design requires framing, which is disabled.",
    ]);
  });

  it("opens a pink palette window, off the desktop, with Aperçu, Charte and Supports fixed", () => {
    const [app] = design.apps;
    expect(app).toMatchObject({
      id: "design",
      title: "design.app.title",
      subtitle: "design.app.subtitle",
      icon: "palette",
      color: "#e11d48",
      permission: "design.read",
      dynamicSidebar: true,
      pathInUrl: true,
      desktop: { page: "hidden" },
    });
    expect(app?.sidebar?.map((entry) => [entry.id, entry.icon, entry.route])).toEqual([
      ["overview", "home", "/"],
      ["system", "palette", "/system"],
      ["supports", "devices", "/supports"],
    ]);
    expect(app?.routes.map((route) => route.path)).toEqual([
      "/",
      "/system",
      "/system/edit",
      "/supports",
      "/screens",
      "/journey/$journey",
      "/screen/$screen",
    ]);
  });

  it("declares the Design spec's kinds and its permissions", () => {
    expect(design.entities?.map((entity) => entity.kind)).toEqual([...DESIGN_KINDS]);
    expect(design.permissions).toEqual(["design.read", "design.write", "design.validate"]);
    // The client's own verbs (KO-703): no role of the agency holds design.validate.
    expect(design.clientOnly).toEqual(["design.validate"]);
    const clients = [
      "design.validateSystem",
      "design.requestSystemChange",
      "design.markScreenValidated",
      "design.markScreenChangeRequested",
    ];
    for (const operation of design.operations) {
      expect([operation.id, operation.permission]).toEqual([
        operation.id,
        clients.includes(operation.id)
          ? "design.validate"
          : operation.effect === "read"
            ? "design.read"
            : "design.write",
      ]);
    }
    expect(design.operations.map((operation) => operation.id).sort()).toEqual([
      "design.acceptSystem",
      "design.addScreen",
      "design.brief",
      "design.clientScreens",
      "design.clientSystem",
      "design.diff",
      "design.dismissScreen",
      "design.dismissSystem",
      "design.journeys",
      "design.markScreenChangeRequested",
      "design.markScreenDrawn",
      "design.markScreenSent",
      "design.markScreenValidated",
      "design.overview",
      "design.proposeScreens",
      "design.proposeSystem",
      "design.requestSystemChange",
      "design.restoreScreen",
      "design.screenList",
      "design.screens",
      "design.sendSystem",
      "design.setLogo",
      "design.setSupports",
      "design.supports",
      "design.system",
      "design.updateScreen",
      "design.updateSystem",
      "design.validateScreenList",
      "design.validateSystem",
    ]);
  });

  it("lets Koklo write only through design.proposeSystem and design.proposeScreens, actions of their own (KO-702, KO-707)", () => {
    expect(
      design.operations.filter((operation) => operation.asksKoklo).map((operation) => operation.id),
    ).toEqual(["design.proposeSystem", "design.proposeScreens"]);
  });

  it("joins the client's Votre projet as À quoi il ressemble, with La charte and Les écrans, from the framing (KO-703, KO-710)", () => {
    expect(design.spaces).toEqual(["product", "client"]);
    const group = design.apps[0]?.clientGroup;
    expect(group).toMatchObject({
      joins: "idea",
      label: "design.client.group",
      stage: "framing",
      // La charte to validate (KO-703) and the screens sent to her (KO-808).
      attention: [
        { operation: "design.clientSystem", permission: "design.validate" },
        { operation: "design.clientScreens", permission: "design.validate" },
      ],
    });
    expect(group?.routes.map((route) => route.path)).toEqual([
      "/design/charte",
      "/design/ecrans",
      "/design/ecrans/$screen",
    ]);
    // The agency's roles never hold design.validate; the client's role does.
    expect(manifestIssues([framing, design], options)).toEqual([]);
  });

  it("takes a small picture as a data URL for the logo, never a link", () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect(Logo.parse(png)).toBe(png);
    expect(() => Logo.parse("https://example.com/logo.png")).toThrow();
    expect(() => Logo.parse("data:image/svg+xml;base64,PHN2Zz4=")).toThrow();
    expect(() => Logo.parse(`data:image/png;base64,${"A".repeat(LOGO_MAX_LENGTH)}`)).toThrow();
    expect(
      setLogo.log?.({ input: { projectId: "x", logo: null }, output: { logo: null } }),
    ).toEqual({
      key: "design.log.logoRemoved",
      params: {},
    });
    expect(setLogo.log?.({ input: { projectId: "x", logo: png }, output: { logo: png } })).toEqual({
      key: "design.log.logoSet",
      params: {},
    });
  });
});
