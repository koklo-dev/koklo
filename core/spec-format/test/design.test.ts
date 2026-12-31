import { describe, expect, it } from "vitest";
import {
  type DesignJourney,
  type DesignScreen,
  type DesignScreenList,
  type DesignSupports,
  type DesignSystem,
  emitDesignJourney,
  emitDesignScreen,
  emitDesignScreenList,
  emitDesignSupports,
  emitDesignSystem,
  isJourneySlug,
  journeySlugOf,
  parseDesignJourney,
  parseDesignScreen,
  parseDesignScreenList,
  parseDesignSupports,
  parseDesignSystem,
  parseLegacyDesignScreen,
} from "../src/index.ts";

const typeface = {
  font: "Fraunces",
  fallback: "Georgia",
  weight: 400,
  sizes: { desktop: 28, phone: 23 },
  lineHeight: 1.15,
};

const system: DesignSystem = {
  revision: 1,
  state: "validated",
  proposed: { by: "koklo", at: "2027-02-03T08:12:00.000Z" },
  accepted: { by: "11111111-1111-4111-8111-111111111111", at: "2027-02-03T09:00:00.000Z" },
  validated: { by: "22222222-2222-4222-8222-222222222222", at: "2027-02-03T15:00:00.000Z" },
  colors: [
    { name: "Prune", value: "#4A2545", usage: "Boutons, titres, ce qui se touche" },
    { name: "Encre", value: "#1D1B1F", usage: "Texte" },
  ],
  typography: {
    titles: typeface,
    text: { ...typeface, font: "Inter", fallback: "", sizes: { desktop: 15 }, lineHeight: 1.5 },
  },
  components: [
    {
      name: "Bouton principal",
      role: "L’action de l’écran",
      tokens: ["Prune"],
      states: ["Appuyé"],
    },
  ],
  why: ["Le prune vient du logo que Marie a déposé avec l’idée."],
};

const screen: DesignScreen = {
  id: "S-04",
  title: "Choix du créneau",
  purpose: "La semaine, les heures libres, l’employée.",
  journey: "P-reserver",
  features: ["F-004", "F-005"],
  states: ["Chargement"],
  data: ["Créneau.début"],
  notes: { phone: "Trois heures par ligne." },
  state: "with_client",
};

describe("the Design spec (KO-701)", () => {
  it("writes the design system in snake_case and reads it back identically", () => {
    const text = emitDesignSystem(system);
    expect(text).toContain("line_height: 1.15");
    expect(text).not.toContain("lineHeight");
    const parsed = parseDesignSystem("design/system.yaml", text);
    expect(parsed).toEqual({ ok: true, value: system });
    expect(emitDesignSystem(parsed.ok ? parsed.value : system)).toBe(text);
  });

  it("keeps the sample and what Koklo proposed it from (KO-702)", () => {
    const proposed: DesignSystem = {
      ...system,
      state: "proposed",
      sample: { title: "Choisissez un créneau", text: "Coupe femme · 45 min · 38 €" },
      basis: { logo: true, features: 28 },
    };
    const text = emitDesignSystem(proposed);
    expect(text).toContain("basis:");
    expect(parseDesignSystem("design/system.yaml", text)).toEqual({ ok: true, value: proposed });
  });

  it("keeps when the team sent it to the client (KO-703)", () => {
    const sent: DesignSystem = {
      ...system,
      state: "accepted",
      sent: { by: "11111111-1111-4111-8111-111111111111", at: "2027-02-04T10:00:00.000Z" },
    };
    delete (sent as { validated?: unknown }).validated;
    const text = emitDesignSystem(sent);
    expect(text).toContain("sent:");
    expect(parseDesignSystem("design/system.yaml", text)).toEqual({ ok: true, value: sent });
  });

  it("keeps how the team set a component by hand (KO-705), and refuses a look out of range", () => {
    const set: DesignSystem = {
      ...system,
      revision: 2,
      components: [
        {
          ...(system.components[0] as DesignSystem["components"][number]),
          look: {
            fill: "Prune",
            text: { color: "Encre", size: 14, weight: 600 },
            radius: 14,
            height: 44,
            padding: 22,
          },
        },
      ],
    };
    const text = emitDesignSystem(set);
    expect(text).toContain("look:");
    expect(parseDesignSystem("design/system.yaml", text)).toEqual({ ok: true, value: set });
    expect(
      parseDesignSystem("design/system.yaml", text.replace("height: 44", "height: 4")).ok,
    ).toBe(false);
  });

  it("refuses a colour that is not #rrggbb, with the path of the file", () => {
    const text = emitDesignSystem(system).replace("#4A2545", "prune");
    const parsed = parseDesignSystem("design/system.yaml", text);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.issues[0]?.path).toBe("design/system.yaml");
  });

  it("round-trips the supports, the list, a screen and a journey", () => {
    const supports: DesignSupports = {
      supports: [
        { id: "phone", priority: "first", width: 390, clientValidates: true },
        { id: "tablet", priority: "excluded", width: 768, clientValidates: false },
      ],
    };
    const list: DesignScreenList = {
      state: "validated",
      validated: { by: "koklo", at: "2027-02-04T10:00:00.000Z" },
    };
    const journey: DesignJourney = {
      id: "P-reserver",
      title: "Réserver",
      description: "De l’accueil à la confirmation.",
      position: 1,
      screens: ["S-01", "S-04"],
    };
    expect(parseDesignSupports("design/supports.yaml", emitDesignSupports(supports))).toEqual({
      ok: true,
      value: supports,
    });
    expect(emitDesignSupports(supports)).toContain("client_validates: true");
    expect(parseDesignScreenList("design/screens.yaml", emitDesignScreenList(list))).toEqual({
      ok: true,
      value: list,
    });
    expect(parseDesignScreen("design/screens/S-04.yaml", emitDesignScreen(screen))).toEqual({
      ok: true,
      value: screen,
    });
    expect(parseDesignJourney("design/flows/P-reserver.yaml", emitDesignJourney(journey))).toEqual({
      ok: true,
      value: journey,
    });
  });

  it("keeps a screen's components and exact texts in order (KO-709), and refuses one on two lines", () => {
    const sheet: DesignScreen = {
      ...screen,
      components: ["Barre d’étapes", "Liste déroulante"],
      texts: ["Choisissez un créneau", "Continuer"],
    };
    const text = emitDesignScreen(sheet);
    expect(text).toContain("texts:\n  - Choisissez un créneau\n  - Continuer\n");
    expect(parseDesignScreen("design/screens/S-04.yaml", text)).toEqual({ ok: true, value: sheet });
    // Without them, the file stays as it was.
    expect(emitDesignScreen(screen)).not.toContain("texts:");
    const broken = text.replace("- Continuer", '- "Conti\\nnuer"');
    expect(parseDesignScreen("design/screens/S-04.yaml", broken).ok).toBe(false);
  });

  it("reads past a planned_for line, refuses a support listed twice or a list that is no mapping", () => {
    const text = `${emitDesignScreen(screen)}planned_for: v0.1.0\n`;
    expect(parseDesignScreen("design/screens/S-04.yaml", text)).toEqual({
      ok: true,
      value: screen,
    });
    const twice =
      "supports:\n  - {id: phone, priority: first, width: 390, client_validates: true}\n  - {id: phone, priority: then, width: 390, client_validates: true}\n";
    expect(parseDesignSupports("design/supports.yaml", twice).ok).toBe(false);
    expect(parseDesignScreenList("design/screens.yaml", "- a\n").ok).toBe(false);
    expect(parseDesignScreenList("design/screens.yaml", "a: [").ok).toBe(false);
  });

  it("reads a legacy screen (S-01.json, spec v1) as a screen to draw", () => {
    const legacy = JSON.stringify({
      id: "S-01",
      features: ["F-001"],
      roles: [],
      arbre: { composant: "Page" },
      etats: ["vide", "chargement"],
    });
    expect(parseLegacyDesignScreen("design/screens/S-01.json", legacy)).toEqual({
      ok: true,
      value: {
        id: "S-01",
        title: "S-01",
        purpose: "",
        journey: null,
        features: ["F-001"],
        states: ["vide", "chargement"],
        data: [],
        notes: {},
        state: "to_draw",
      },
    });
    expect(parseLegacyDesignScreen("design/screens/S-02.json", "{}")).toMatchObject({
      ok: true,
      value: { id: "S-02", features: [], states: [] },
    });
    expect(parseLegacyDesignScreen("design/screens/S-01.json", "{").ok).toBe(false);
  });

  it("names a journey's file by its slug", () => {
    expect(journeySlugOf("P-apres-la-reservation")).toBe("apres-la-reservation");
    expect(isJourneySlug("apres-la-reservation")).toBe(true);
    expect(isJourneySlug("Après")).toBe(false);
  });
});
