import { describe, expect, it } from "vitest";
import { finCharteSystem } from "../src/demo/fin-design.ts";
import {
  addComponent,
  editedSystem,
  editIssues,
  editOf,
  renameColor,
  setLook,
  unchanged,
} from "../src/domain/edit.ts";
import { colorNamed, LOOK_PARTS, lookOf, nameOfColor, paletteOf } from "../src/ui/render/tokens.ts";

const CHARTE = finCharteSystem("marie", "lea", "awa");

describe("the design system edited by hand (KO-705)", () => {
  it("renames a colour in every component that names it", () => {
    const edit = setLook(editOf(CHARTE), 0, {
      fill: "Prune",
      text: { color: "Crème", size: 14, weight: 600 },
    });
    const renamed = renameColor(edit, 0, "Aubergine");
    expect(renamed.colors[0]?.name).toBe("Aubergine");
    expect(renamed.components[0]?.tokens).toContain("Aubergine");
    expect(renamed.components[0]?.tokens).not.toContain("Prune");
    expect(renamed.components[0]?.look).toMatchObject({
      fill: "Aubergine",
      text: { color: "Crème" },
    });
    // A name cleared while typing leaves the components alone, and the check says it is missing.
    const cleared = renameColor(edit, 0, "");
    expect(cleared.components[0]?.tokens).toContain("Prune");
    expect(editIssues(cleared)).toEqual([
      { key: "design.issue.colorName", index: 0 },
      // Its look names a colour the charte no longer holds by that name.
      { key: "design.issue.componentColor", index: 0 },
    ]);
  });

  it("adds the colours a look names to the component's tokens, and leaves out a look with nothing set", () => {
    const field = CHARTE.components.findIndex((item) => item.name === "Champ de saisie");
    const set = setLook(editOf(CHARTE), field, { fill: "Or" });
    expect(set.components[field]?.tokens).toEqual(["Encre", "Rose poudré", "Or"]);
    const none = setLook(editOf(CHARTE), field, { fill: undefined });
    expect(none.components[field]).not.toHaveProperty("look");
  });

  it("adds a component with a unique name", () => {
    const once = addComponent(editOf(CHARTE), "Nouveau composant", "Prune");
    const twice = addComponent(once, "Nouveau composant", "Prune");
    expect(twice.components.slice(-2).map((item) => item.name)).toEqual([
      "Nouveau composant",
      "Nouveau composant 2",
    ]);
    expect(twice.components.at(-1)).toMatchObject({ tokens: ["Prune"], role: "" });
  });

  it("flags what does not hold: a name twice, a value that is not #rrggbb, a paid font, a missing colour", () => {
    const edit = editOf(CHARTE);
    expect(editIssues(edit)).toEqual([]);
    const broken = {
      ...edit,
      colors: edit.colors.map((color, index) =>
        index === 1 ? { ...color, name: "prune", value: "rose" } : color,
      ),
      typography: {
        ...edit.typography,
        text: { ...edit.typography.text, font: "Helvetica Neue", sizes: { desktop: 4 } },
      },
      components: edit.components.map((component, index) =>
        index === 0 ? { ...component, look: { fill: "Bleu" } } : component,
      ),
    };
    expect(editIssues(broken).map((issue) => issue.key)).toEqual([
      "design.issue.colorTwice",
      "design.issue.colorValue",
      "design.issue.font",
      "design.issue.size",
      "design.issue.componentColor",
    ]);
  });

  it("writes the next revision, accepted by who saved it, its sending and validation cleared", () => {
    const edit = editOf(CHARTE);
    expect(unchanged(edit, CHARTE)).toBe(true);
    // A door may give the keys in another order: it is still the same system.
    const reordered = {
      ...edit,
      colors: edit.colors.map(({ name, value, usage }) => ({ usage, value, name })),
    };
    expect(unchanged(reordered, CHARTE)).toBe(true);
    const changed = renameColor(edit, 3, "Doré");
    expect(unchanged(changed, CHARTE)).toBe(false);
    const next = editedSystem(CHARTE, changed, { by: "awa", at: "2027-02-05T10:00:00.000Z" });
    expect(next).toMatchObject({ revision: 2, state: "accepted", accepted: { by: "awa" } });
    expect(next).not.toHaveProperty("sent");
    expect(next).not.toHaveProperty("validated");
    expect(next.proposed).toEqual(CHARTE.proposed);
    expect(next.why).toEqual(CHARTE.why);
  });
});

describe("a component drawn from its look (KO-705)", () => {
  const primary = CHARTE.components.find((item) => item.name === "Bouton principal");
  if (!primary) throw new Error("no primary button");

  it("draws the renderer's defaults when nothing is set, as the charte shows them", () => {
    expect(lookOf(primary, CHARTE)).toEqual({
      fill: "#4A2545",
      border: "#4A2545",
      radius: 12,
      height: 40,
      padding: 20,
      text: { color: "#FBF6F1", size: 14, weight: 600 },
    });
    expect(nameOfColor(CHARTE, "#fbf6f1")).toBe("Crème");
    expect(colorNamed(CHARTE, " prune ")).toBe("#4A2545");
    expect(LOOK_PARTS.steps).toEqual(["fill"]);
  });

  it("takes what the team set: the fill by name, the text that reads on it, sizes in px", () => {
    const drawn = lookOf(
      { ...primary, look: { fill: "Rose poudré", radius: 20, height: 44 } },
      CHARTE,
    );
    // The text follows the new fill: the ink reads on the light pink.
    expect(drawn).toMatchObject({ fill: "#F3D9D6", radius: 20, height: 44, padding: 20 });
    expect(drawn.text.color).toBe(paletteOf(CHARTE).ink);
    // A colour the charte no longer holds is left out.
    expect(lookOf({ ...primary, look: { fill: "Bleu" } }, CHARTE).fill).toBe("#4A2545");
  });
});
