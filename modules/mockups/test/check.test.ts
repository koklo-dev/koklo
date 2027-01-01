import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { S05_CHECK, S05_CHECK_INPUT, S05_DESKTOP, S05_PHONE } from "../src/demo/fin-mockups.ts";
import { checkMockup, slugOf, stateOf } from "../src/domain/check.ts";
import { hexOf, isCharteColor, parseColor } from "../src/domain/colors.ts";
import { familiesOf, rulesOf, shorthandFamiliesOf } from "../src/domain/css.ts";
import { readCheck } from "../src/operations/check.ts";

const page = (style: string, body: string) =>
  `<!doctype html><html><head><style>${style}</style></head><body>${body}</body></html>`;

const check = (documents: Parameters<typeof checkMockup>[0]["documents"], more = {}) =>
  checkMockup({ ...S05_CHECK_INPUT, documents, ...more });

/** A colour the test knows to be one. */
const color = (text: string) => {
  const parsed = parseColor(text);
  if (!parsed) throw new Error(`${text} is not a colour`);
  return parsed;
};

const line = (result: ReturnType<typeof checkMockup>, id: string) =>
  result.lines.find((item) => item.id === id);

describe("Koklo's check of a mockup (KO-803)", () => {
  it("gives board FinMaquettes' lines for S-05: the charte and F-007 passed, the message not drawn", () => {
    expect(S05_CHECK.lines.map((item) => [item.id, item.status])).toEqual([
      ["charte", "passed"],
      ["criteria:F-007", "passed"],
      ["states", "warning"],
    ]);
    expect(line(S05_CHECK, "criteria:F-007")?.count).toEqual({ done: 4, total: 4 });
    expect(line(S05_CHECK, "states")?.items).toEqual([
      { value: "téléphone mal écrit", kind: "message" },
    ]);
  });

  it("says which colour is outside the charte, and where, on which support", () => {
    const result = check({
      phone: S05_PHONE,
      desktop: page(
        ".cta { background: #ff0000; color: #fff; }",
        '<button class="cta">Payer</button><p data-k="note" style="color: rgb(37, 99, 235)">Note</p>',
      ),
    });
    const charte = line(result, "charte");
    expect(charte?.status).toBe("warning");
    expect(charte?.items).toEqual([
      { value: "#ff0000", kind: "color", support: "desktop", where: ".cta" },
      { value: "#2563eb", kind: "color", support: "desktop", where: '[data-k="note"]' },
    ]);
    expect(charte?.detail).toContain("#ff0000 in .cta (desktop)");
  });

  it("takes a charte colour lighter, darker or see-through, and the greys, as the charte's", () => {
    const palette = S05_CHECK_INPUT.charte?.colors.map((value) => color(value)) ?? [];
    for (const derived of ["#6b5f68", "#eadfd9", "#fff", "rgba(74, 37, 69, .4)", "#d9b8b4"]) {
      expect(isCharteColor(color(derived), palette), derived).toBe(true);
    }
    for (const outside of ["#ff0000", "red", "#2563eb", "hsl(140, 60%, 40%)"]) {
      expect(isCharteColor(color(outside), palette), outside).toBe(false);
    }
    expect(hexOf(color("#4A2545cc"))).toBe("#4a2545");
    expect(parseColor("currentColor")).toBeNull();
  });

  it("says which font is not the charte's, and lets the fallbacks and generic families be", () => {
    const result = check({
      phone: page(
        'h1 { font-family: "Fraunces", Georgia, serif; } p { font: 600 15px/1.4 Arial, sans-serif; } :root { --font-code: "Fira Code", monospace; --font-size: 15px; }',
        "<h1>Titre</h1><p>Texte</p>",
      ),
    });
    expect(line(result, "charte")?.items).toEqual([
      { value: "Arial", kind: "font", support: "phone", where: "p" },
      { value: "Fira Code", kind: "font", support: "phone", where: ":root" },
    ]);
  });

  it("counts a feature's criteria that have their element, and names the missing one", () => {
    const three = S05_PHONE.replace(' data-criterion="F-007.4"', "");
    const result = check({ phone: three });
    expect(line(result, "criteria:F-007")).toMatchObject({
      status: "warning",
      count: { done: 3, total: 4 },
      items: [{ value: "F-007.4", kind: "criterion" }],
    });
    // A criterion marked on one support only counts: the desktop has no SMS reminder.
    expect(line(check({ phone: S05_PHONE, desktop: S05_DESKTOP }), "criteria:F-007")?.status).toBe(
      "passed",
    );
  });

  it("says a feature whose criteria cannot be read, and leaves out one without criteria", () => {
    const result = check(
      { phone: S05_PHONE },
      {
        features: [
          { id: "F-007", criteria: null },
          { id: "F-008", criteria: 0 },
        ],
      },
    );
    expect(result.lines.filter((item) => item.id.startsWith("criteria:"))).toEqual([
      expect.objectContaining({ id: "criteria:F-007", status: "warning" }),
    ]);
  });

  it("finds the sheet's exact texts, whitespace aside, and names the missing ones", () => {
    const result = check(
      { phone: S05_PHONE },
      { texts: ["Vos coordonnées", "Continuer  vers le paiement", "Payer plus tard"] },
    );
    expect(line(result, "texts")).toMatchObject({
      status: "warning",
      count: { done: 2, total: 3 },
      items: [{ value: "Payer plus tard", kind: "text" }],
    });
    expect(line(check({ phone: S05_PHONE }), "texts")).toBeUndefined();
  });

  it("finds a state drawn with data-state, by its name or its slug, and names a message not drawn", () => {
    const drawn = S05_PHONE.replace(
      "</form>",
      '<p data-state="telephone-mal-ecrit">Ce numéro semble incomplet.</p><p data-state="Chargement">…</p></form>',
    );
    const states = ["Message « téléphone mal écrit »", "Chargement", "Aucun créneau libre"];
    const result = check({ phone: drawn }, { states });
    expect(line(result, "states")).toMatchObject({
      status: "warning",
      count: { done: 2, total: 3 },
      items: [{ value: "Aucun créneau libre", kind: "state" }],
    });
    expect(stateOf("« téléphone mal écrit »")).toEqual({
      kind: "message",
      name: "téléphone mal écrit",
    });
    expect(slugOf("Téléphone mal écrit")).toBe("telephone-mal-ecrit");
    expect(line(check({ phone: drawn }, { states: states.slice(0, 2) }), "states")?.status).toBe(
      "passed",
    );
  });

  it("says when there is no charte to compare with", () => {
    const result = check({ phone: S05_PHONE }, { charte: null });
    expect(result.lines[0]).toMatchObject({ id: "nocharte", status: "warning" });
  });
});

describe("the CSS the check reads (KO-803)", () => {
  it("opens nested at-rules and keeps each rule's selector", () => {
    const rules = rulesOf(
      '/* x */ @charset "utf-8"; :root { --a: #fff; } @media (min-width: 600px) { .b { color: red; } } @font-face { font-family: "X"; src: url(data:font/woff2;base64,AA) }',
    );
    expect(rules.map((rule) => rule.selector)).toEqual([":root", ".b", "@font-face"]);
    expect(rules[1]?.declarations).toEqual([{ property: "color", value: "red" }]);
  });

  it("reads the families of font-family and of the font shorthand", () => {
    expect(familiesOf('"Fraunces", Georgia, serif')).toEqual(["Fraunces", "Georgia", "serif"]);
    expect(shorthandFamiliesOf('italic 600 21.5px / 1.2 "Inter", sans-serif')).toEqual([
      "Inter",
      "sans-serif",
    ]);
    expect(shorthandFamiliesOf("600 21.5px var(--font-texte)")).toEqual(["var(--font-texte)"]);
  });
});

describe("mockups.check (KO-803)", () => {
  const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
  const ctxOf = (data: Record<string, unknown> | null, team = true) =>
    ({
      projectId: PROJECT,
      actor: { kind: "person", userId: "u1" },
      can: async (permission: string) => (permission === "team.members" ? team : true),
      spec: {
        list: async (kind: string) =>
          kind === "mockups.mockup" && data ? [{ key: "S-05", version: 1, data }] : [],
      },
    }) as unknown as OperationContext;
  const stored = {
    screen: "S-05",
    revision: 2,
    supports: ["phone", "desktop"],
    drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
    at: "2027-02-05T09:30:00.000Z",
    check: S05_CHECK,
  };

  it("reads the check stored with the current revision", async () => {
    const read = await runOperation(
      readCheck,
      { projectId: PROJECT, screenId: "s-05" },
      ctxOf(stored),
    );
    expect(read).toEqual({ screen: "S-05", revision: 2, check: S05_CHECK });
  });

  it("gives no check for a revision saved before the check existed", async () => {
    const { check: _, ...old } = stored;
    const read = await runOperation(
      readCheck,
      { projectId: PROJECT, screenId: "S-05" },
      ctxOf(old),
    );
    expect(read.check).toBeNull();
  });

  it("refuses a screen not drawn, an earlier revision, and the client", async () => {
    await expect(
      runOperation(readCheck, { projectId: PROJECT, screenId: "S-05" }, ctxOf(null)),
    ).rejects.toMatchObject({ messageKey: "mockups.error.notDrawn" });
    await expect(
      runOperation(readCheck, { projectId: PROJECT, screenId: "S-05", revision: 1 }, ctxOf(stored)),
    ).rejects.toMatchObject({ messageKey: "mockups.error.noRevision" });
    await expect(
      runOperation(readCheck, { projectId: PROJECT, screenId: "S-05" }, ctxOf(stored, false)),
    ).rejects.toMatchObject({ messageKey: "mockups.error.teamOnly" });
    expect(readCheck).toMatchObject({ permission: "design.read", effect: "read" });
  });
});
