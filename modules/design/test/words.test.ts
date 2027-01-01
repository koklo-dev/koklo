import { bindMessages } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import type { DesignOverview } from "../koklo.module.ts";
import { designMessages } from "../src/messages.ts";
import {
  howLines,
  overviewLine,
  screensCardLine,
  supportsCard,
  systemCardLine,
} from "../src/ui/app/words.ts";

const m = bindMessages(designMessages, "fr-FR");
const day = () => "3 févr.";
const KOKLO = { by: "koklo", name: null, at: "2027-02-01T10:00:00.000Z" };

const SYSTEM = {
  state: "proposed",
  proposed: KOKLO,
  accepted: null,
  sent: null,
  validated: null,
  revision: 1,
  colors: [],
  changeRequested: false,
} satisfies NonNullable<DesignOverview["system"]>;
const LIST = {
  state: "proposed",
  proposed: KOKLO,
  accepted: null,
  sent: null,
  validated: null,
} satisfies NonNullable<DesignOverview["list"]>;

const base: DesignOverview = {
  canWrite: true,
  empty: false,
  system: SYSTEM,
  supports: [{ id: "phone", priority: "first", width: 390, clientValidates: true }],
  list: LIST,
  screens: { total: 5, validated: 0, withClient: 0, toReview: 2 },
  journeys: [],
  version: "0.1.0",
  frozenFor: null,
  frozenAt: null,
  canFreeze: false,
  client: null,
  logo: null,
  drawn: null,
};

describe("the overview's words before the client validates", () => {
  it("says a proposal is to review, and names no client yet", () => {
    expect(overviewLine(m, base)).toBe(
      "Charte proposée par Koklo, à relire · 0 écran validé sur 5, 2 à relire",
    );
    expect(systemCardLine(m, base, day)).toBe(
      "Proposée par Koklo, à relire. Aucun écran ne l’utilise tant qu’elle n’est pas validée.",
    );
    expect(screensCardLine(m, base)).toBe(
      "Dessinés un par un, validés par la cliente sur téléphone.",
    );
    expect(supportsCard(m, base)).toEqual([
      "Téléphone seulement",
      "La cliente valide sur téléphone.",
    ]);
    expect(howLines(m, base, day).map((line) => line.detail)).toEqual([
      "Proposé par Koklo, à relire",
      "5 écrans proposés, à relire",
      "0 sur 5 validés",
      "quand les 5 sont validés",
    ]);
  });

  it("says an accepted proposal goes to the client, and what is frozen", () => {
    const accepted: DesignOverview = {
      ...base,
      client: "Marie",
      system: { ...SYSTEM, state: "accepted", accepted: KOKLO },
      list: { ...LIST, state: "accepted", accepted: KOKLO },
      supports: [],
      frozenFor: "0.1.0",
    };
    expect(overviewLine(m, { ...accepted, frozenFor: null })).toContain(
      "Charte acceptée, à envoyer à Marie",
    );
    expect(systemCardLine(m, accepted, day)).toContain("à faire valider par Marie");
    expect(screensCardLine(m, accepted)).toBe("Dessinés un par un, validés par Marie.");
    expect(supportsCard(m, accepted)).toEqual([
      "Pas encore choisis",
      "Koklo les propose avec la charte.",
    ]);
    const lines = howLines(m, accepted, day);
    expect(lines.map((line) => line.state)).toEqual(["done", "done", "done", "done"]);
    expect(lines[1]?.detail).toBe("5 écrans, relue, à envoyer à Marie");
  });

  it("says since when the Design is frozen, and how many screens Marie validated (KO-711)", () => {
    const frozen: DesignOverview = {
      ...base,
      client: "Marie",
      system: { ...SYSTEM, state: "validated", validated: KOKLO },
      list: { ...LIST, state: "validated", validated: KOKLO },
      screens: { total: 14, validated: 14, withClient: 0, toReview: 0 },
      frozenFor: "0.1.0",
      frozenAt: "2027-02-06T10:00:00.000Z",
    };
    const dayOf = (iso: string) =>
      new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }).format(
        new Date(iso),
      );
    expect(overviewLine(m, frozen, dayOf)).toBe(
      "Figé pour v0.1.0 le 6 févr. · 14 écrans validés par Marie",
    );
    expect(overviewLine(m, { ...frozen, frozenAt: null }, dayOf)).toBe(
      "Figé pour v0.1.0 · 14 écrans validés par Marie",
    );
    expect(howLines(m, frozen, dayOf).map((line) => [line.state, line.detail])).toEqual([
      ["done", "Proposé par Koklo, relu, validé par Marie le 1 févr."],
      ["done", "14 écrans, validée par Marie le 1 févr."],
      ["done", "14 sur 14 validés"],
      ["done", "le 6 févr., pour v0.1.0"],
    ]);
  });

  it("says when the design system is with the client, and when she asks for a change (KO-703)", () => {
    const sent: DesignOverview = {
      ...base,
      client: "Marie",
      system: {
        ...SYSTEM,
        state: "accepted",
        accepted: KOKLO,
        sent: { ...KOKLO, at: "2027-02-04T10:00:00.000Z" },
      },
    };
    expect(overviewLine(m, sent)).toContain("Charte chez Marie");
    expect(systemCardLine(m, sent, day)).toBe(
      "Envoyée à Marie le 3 févr., à valider avant le premier écran.",
    );
    expect(howLines(m, sent, day)[0]?.detail).toBe("Proposé par Koklo, relu, chez Marie");
    const change: DesignOverview = {
      ...sent,
      system: { ...(sent.system as NonNullable<DesignOverview["system"]>), changeRequested: true },
    };
    expect(overviewLine(m, change)).toContain("Marie demande un changement à la charte");
    expect(systemCardLine(m, change, day)).toBe(
      "Marie demande un changement : ajustez-la, puis renvoyez-la.",
    );
    expect(howLines(m, change, day)[0]?.detail).toBe(
      "Proposé par Koklo, relu, Marie demande un changement",
    );
  });

  it("says nothing exists yet", () => {
    const none: DesignOverview = {
      ...base,
      empty: true,
      system: null,
      list: null,
      supports: [],
      screens: { total: 0, validated: 0, withClient: 0, toReview: 0 },
    };
    expect(overviewLine(m, none)).toBe("Pas encore de charte · pas encore d’écrans");
    expect(screensCardLine(m, none)).toBe(
      "Koklo propose la liste des écrans une fois la charte validée.",
    );
    expect(howLines(m, none, day).map((line) => line.detail)).toEqual([
      "Proposé par Koklo à partir de l’idée",
      "Après le design system",
      "Un écran à la fois",
      "quand tous les écrans sont validés",
    ]);
  });
});
