import { describe, expect, it } from "vitest";
import { defaultCodecs } from "../src/codecs.ts";

const codecs = defaultCodecs();
const typeface = {
  font: "Inter",
  fallback: "",
  weight: 400,
  sizes: { phone: 15 },
  lineHeight: 1.5,
};

/** One element of each kind of the Design spec, with its file (KO-701). */
const cases = [
  {
    kind: "design.system",
    key: "system",
    path: "design/system.yaml",
    data: {
      revision: 2,
      state: "accepted",
      colors: [],
      typography: { titles: typeface, text: typeface },
      components: [],
      why: [],
    },
  },
  {
    kind: "design.supports",
    key: "supports",
    path: "design/supports.yaml",
    data: { supports: [{ id: "phone", priority: "first", width: 390, clientValidates: true }] },
  },
  {
    kind: "design.screen-list",
    key: "list",
    path: "design/screens.yaml",
    data: { state: "proposed", proposed: { by: "koklo", at: "2027-02-04T10:00:00.000Z" } },
  },
  {
    kind: "design.screen",
    key: "S-12",
    path: "design/screens/S-12.yaml",
    data: {
      id: "S-12",
      title: "Accès des employées",
      purpose: "Ajouter ou retirer une employée.",
      journey: "P-salon",
      features: ["F-028"],
      states: [],
      data: [],
      notes: {},
      state: "to_draw",
    },
  },
  {
    kind: "design.journey",
    key: "P-espace-du-salon",
    path: "design/flows/P-espace-du-salon.yaml",
    data: {
      id: "P-espace-du-salon",
      title: "Espace du salon",
      description: "Ce que voit l’équipe du salon.",
      position: 3,
      screens: ["S-12"],
    },
  },
  {
    kind: "mockups.mockup",
    key: "S-12",
    path: "design/mockups/S-12.yaml",
    data: {
      screen: "S-12",
      revision: 2,
      supports: ["phone", "desktop"],
      drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
      at: "2027-02-05T09:30:00.000Z",
    },
  },
  {
    kind: "mockups.document",
    key: "S-12/phone",
    path: "design/mockups/S-12/phone.html",
    data: {
      screen: "S-12",
      support: "phone",
      html: '<!doctype html>\n<html><body><button data-k="cta">Continuer</button></body></html>\n',
    },
  },
];

describe("the Design spec's codecs (KO-701)", () => {
  it.each(cases)("$kind: validates, names, writes and reads back its file", (item) => {
    const codec = codecs.get(item.kind);
    expect(codec.module).toBe("design");
    expect(codec.validate(item.data)).toEqual({ ok: true, data: item.data });
    expect(codec.keyOf(item.data)).toBe(item.key);
    expect(codec.pathOf(item.key, item.data)).toBe(item.path);
    expect(codecs.forPath(item.path)?.kind).toBe(item.kind);
    expect(codec.parse(item.path, codec.emit(item.data))).toEqual({
      ok: true,
      key: item.key,
      data: item.data,
    });
    expect(codec.validate({ ...item.data, unknown: 1 }).ok).toBe(false);
    // A document is any HTML: only the yaml files have a shape to refuse.
    if (item.kind !== "mockups.document") {
      expect(codec.parse(item.path, "- not a mapping\n").ok).toBe(false);
    }
  });

  it("lists its kinds, held while the preview is off", () => {
    expect(codecs.kindsOf("design")).toEqual(cases.map((item) => item.kind));
  });

  it("plans a screen for a version as a feature (KO-708): its file ends with planned_for", () => {
    const screen = codecs.get("design.screen");
    const data = cases[3]?.data as Record<string, unknown>;
    expect(screen.plannable).toBe(true);
    const file = screen.emit(data, "0.2.0");
    expect(file.trimEnd().endsWith("planned_for: v0.2.0")).toBe(true);
    expect(screen.parse("design/screens/S-12.yaml", file)).toEqual({
      ok: true,
      key: "S-12",
      data,
      plannedFor: "0.2.0",
    });
    expect(screen.parse("design/screens/S-12.yaml", screen.emit(data, null))).toMatchObject({
      plannedFor: null,
    });
    expect(codecs.get("design.journey").plannable).toBeUndefined();
  });

  it("moves a legacy screen to its YAML file, and leaves a YAML one where it is", () => {
    const screen = codecs.get("design.screen");
    const data = cases[3]?.data as Record<string, unknown>;
    expect(screen.migrates?.("design/screens/S-12.json")).toBe(true);
    expect(screen.migrates?.("design/screens/S-12.yaml")).toBe(false);
    expect(screen.relocate?.(data, "design/screens/S-12.json")).toBe("design/screens/S-12.yaml");
    expect(screen.relocate?.(data, "design/screens/S-12.yaml")).toBe("design/screens/S-12.yaml");
    expect(codecs.forPath("design/screens/S-1.yaml")).toBeUndefined();
    expect(codecs.forPath("design/flows/P-Réserver.yaml")).toBeUndefined();
  });

  it("keys a mockup drawn for a later version by its version's folder (KO-810)", () => {
    const mockup = codecs.get("mockups.mockup");
    const path = "design/mockups/v0.2.0/S-12.yaml";
    expect(codecs.forPath(path)?.kind).toBe("mockups.mockup");
    const data = {
      screen: "S-12",
      evolution: "0.2.0",
      revision: 3,
      supports: ["phone"],
      drawnBy: { kind: "person", name: "Awa" },
      at: "2027-02-05T09:30:00.000Z",
    };
    expect(mockup.keyOf(data)).toBe("v0.2.0/S-12");
    expect(mockup.pathOf("v0.2.0/S-12", data)).toBe(path);
    expect(mockup.parse(path, mockup.emit(data))).toMatchObject({ ok: true, key: "v0.2.0/S-12" });
    // A file in a version's folder must say it is drawn for that version.
    const { evolution: _e, ...base } = data;
    expect(mockup.parse(path, mockup.emit(base))).toMatchObject({ ok: false });
    const document = codecs.get("mockups.document");
    const documentPath = "design/mockups/v0.2.0/S-12/phone.html";
    expect(codecs.forPath(documentPath)?.kind).toBe("mockups.document");
    expect(document.parse(documentPath, "<p>Bonjour</p>")).toMatchObject({
      ok: true,
      key: "v0.2.0/S-12/phone",
    });
  });

  it("keys a support's document by its screen and support, and counts the mockups' kinds (KO-802)", () => {
    const document = codecs.get("mockups.document");
    expect(codecs.forPath("design/mockups/S-12/desktop.html")?.kind).toBe("mockups.document");
    expect(codecs.forPath("design/mockups/S-12/watch.html")).toBeUndefined();
    expect(document.parse("design/mockups/S-12/phone.html", "")).toMatchObject({ ok: false });
    const mockups = ["mockups.mockup", "mockups.document"];
    expect(codecs.formatMoves().find((move) => move.to === 5)?.kinds).toEqual(
      expect.arrayContaining(mockups),
    );
    expect(codecs.kindsOf("design")).toEqual(expect.arrayContaining(mockups));
  });

  it("keys a mockup by its file's screen (KO-801)", () => {
    const mockup = codecs.get("mockups.mockup");
    const data = cases[5]?.data as Record<string, unknown>;
    expect(mockup.parse("design/mockups/S-13.yaml", mockup.emit(data))).toMatchObject({
      ok: false,
      message: expect.stringContaining("does not match the file name"),
    });
    expect(mockup.validate({ ...data, supports: ["phone", "phone"] }).ok).toBe(false);
    expect(mockup.validate({ ...data, drawnBy: { kind: "robot", name: "R" } }).ok).toBe(false);
    expect(mockup.plannable).toBeUndefined();
  });
});
