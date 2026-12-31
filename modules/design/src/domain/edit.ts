/**
 * The design system edited by hand in the inspector (KO-705). Pure: the screen keeps the edit until "Enregistrer", the
 * operation checks it and writes the next revision. Colours are referred to by name, so renaming one renames it in
 * every component that uses it.
 */
import { freeFontOf } from "./fonts.ts";
import type { Component, ComponentLook, DesignSystem, Step, Typeface } from "./spec.ts";

/** What the inspector changes: the colours, the two typefaces and the components. */
export interface SystemEdit {
  readonly colors: DesignSystem["colors"];
  readonly typography: DesignSystem["typography"];
  readonly components: readonly Component[];
}

/** A system as an operation gives it: a component's look may be null. */
export interface EditSource {
  readonly colors: SystemEdit["colors"];
  readonly typography: SystemEdit["typography"];
  readonly components: readonly (Omit<Component, "look"> & {
    readonly look?: ComponentLook | null;
  })[];
}

export const editOf = (system: EditSource): SystemEdit => ({
  colors: system.colors.map((color) => ({ ...color })),
  typography: {
    titles: { ...system.typography.titles, sizes: { ...system.typography.titles.sizes } },
    text: { ...system.typography.text, sizes: { ...system.typography.text.sizes } },
  },
  components: system.components.map(componentOf),
});

/** A component as the spec keeps it: a look with nothing set is left out. */
function componentOf(component: EditSource["components"][number]): Component {
  const { look, ...rest } = component;
  const kept = lookOf(look);
  return {
    ...rest,
    tokens: [...component.tokens],
    states: [...component.states],
    ...(kept ? { look: kept } : {}),
  };
}

function lookOf(look: ComponentLook | null | undefined): ComponentLook | undefined {
  if (!look) return undefined;
  const entries = Object.entries(look).filter(([, value]) => value !== undefined && value !== null);
  return entries.length > 0 ? (Object.fromEntries(entries) as ComponentLook) : undefined;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The colour at `index` renamed `name`: every component that names it (its tokens, its fill, its text) follows. An
 * empty name is kept as typed, so the field can be cleared and filled again; the check says it is missing.
 */
export function renameColor(edit: SystemEdit, index: number, name: string): SystemEdit {
  const before = edit.colors[index]?.name;
  if (before === undefined) return edit;
  const follow = (token: string) => (same(token, before) && name.trim() ? name : token);
  return {
    ...edit,
    colors: edit.colors.map((color, at) => (at === index ? { ...color, name } : color)),
    components: name.trim()
      ? edit.components.map((component) => ({
          ...component,
          tokens: component.tokens.map(follow),
          ...(component.look
            ? {
                look: {
                  ...component.look,
                  ...(component.look.fill ? { fill: follow(component.look.fill) } : {}),
                  ...(component.look.text
                    ? { text: { ...component.look.text, color: follow(component.look.text.color) } }
                    : {}),
                },
              }
            : {}),
        }))
      : edit.components,
  };
}

/**
 * A component's look changed: the colours it names join its tokens (a component lists the colours it uses), so a
 * screen's sheet (KO-709) and the coding agent read them.
 */
export function setLook(edit: SystemEdit, index: number, look: ComponentLook): SystemEdit {
  return {
    ...edit,
    components: edit.components.map((component, at) => {
      if (at !== index) return component;
      const named = [look.fill, look.text?.color].filter((name): name is string => Boolean(name));
      const tokens = [
        ...component.tokens,
        ...named.filter((name) => !component.tokens.some((token) => same(token, name))),
      ];
      const kept = lookOf(look);
      const { look: _old, ...rest } = component;
      return { ...rest, tokens, ...(kept ? { look: kept } : {}) };
    }),
  };
}

/** A new component (`+ Ajouter un composant`): its name, unique, using the system's action colour. */
export function addComponent(
  edit: SystemEdit,
  name: string,
  color: string | undefined,
): SystemEdit {
  let unique = name;
  for (let n = 2; edit.components.some((item) => same(item.name, unique)); n += 1) {
    unique = `${name} ${n}`;
  }
  return {
    ...edit,
    components: [
      ...edit.components,
      { name: unique, role: "", tokens: color ? [color] : [], states: ["pressed", "disabled"] },
    ],
  };
}

export const HEX = /^#[0-9a-fA-F]{6}$/;

/** What does not hold in an edit, as a catalog key and the element it is about; empty when it can be saved. */
export type EditIssue =
  | { readonly key: "design.issue.colorName"; readonly index: number }
  | { readonly key: "design.issue.colorTwice"; readonly index: number }
  | { readonly key: "design.issue.colorValue"; readonly index: number }
  | { readonly key: "design.issue.font"; readonly typeface: "titles" | "text" }
  | { readonly key: "design.issue.size"; readonly typeface: "titles" | "text" }
  | { readonly key: "design.issue.componentName"; readonly index: number }
  | { readonly key: "design.issue.componentTwice"; readonly index: number }
  | { readonly key: "design.issue.componentColor"; readonly index: number };

const between = (value: number | undefined, min: number, max: number) =>
  value === undefined || (Number.isInteger(value) && value >= min && value <= max);

function typefaceIssues(typeface: Typeface, which: "titles" | "text"): EditIssue[] {
  const issues: EditIssue[] = [];
  if (!freeFontOf(typeface.font)) issues.push({ key: "design.issue.font", typeface: which });
  const sizes = Object.values(typeface.sizes);
  const sizesHold =
    sizes.length > 0 &&
    sizes.every((size) => between(size, 8, 200)) &&
    Number.isInteger(typeface.weight) &&
    typeface.weight >= 100 &&
    typeface.weight <= 900 &&
    typeface.lineHeight >= 0.8 &&
    typeface.lineHeight <= 3;
  if (!sizesHold) issues.push({ key: "design.issue.size", typeface: which });
  return issues;
}

/**
 * Checks an edit before it is saved: every colour named once, `#rrggbb`; free fonts only (the client's site serves
 * them itself), sizes, weight and line height in range; every component named once, naming only colours the system
 * holds in its look, its sizes in range.
 */
export function editIssues(edit: SystemEdit): EditIssue[] {
  const issues: EditIssue[] = [];
  edit.colors.forEach((color, index) => {
    if (!color.name.trim()) issues.push({ key: "design.issue.colorName", index });
    else if (edit.colors.findIndex((other) => same(other.name, color.name)) !== index) {
      issues.push({ key: "design.issue.colorTwice", index });
    }
    if (!HEX.test(color.value)) issues.push({ key: "design.issue.colorValue", index });
  });
  issues.push(...typefaceIssues(edit.typography.titles, "titles"));
  issues.push(...typefaceIssues(edit.typography.text, "text"));
  const held = (name: string | undefined) =>
    name === undefined || edit.colors.some((color) => same(color.name, name));
  edit.components.forEach((component, index) => {
    if (!component.name.trim()) issues.push({ key: "design.issue.componentName", index });
    else if (edit.components.findIndex((other) => same(other.name, component.name)) !== index) {
      issues.push({ key: "design.issue.componentTwice", index });
    }
    const look = component.look;
    const lookHolds =
      !look ||
      (held(look.fill) &&
        held(look.text?.color) &&
        between(look.text?.size, 8, 96) &&
        between(look.text?.weight, 100, 900) &&
        between(look.radius, 0, 100) &&
        between(look.height, 16, 200) &&
        between(look.padding, 0, 100));
    if (!lookHolds) issues.push({ key: "design.issue.componentColor", index });
  });
  return issues;
}

/** Whether an edit changes nothing of the system it started from. */
export const unchanged = (edit: EditSource, system: EditSource): boolean =>
  canonical(editOf(edit)) === canonical(editOf(system));

/** JSON with each object's keys sorted: a door may give the keys in another order than the spec keeps them. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : inner,
  );
}

/**
 * The next revision of the system, edited (KO-705): `revision` n+1 with the edit's colours, typography and components.
 * The team owns what it edits, so it is accepted by whoever saved it; a system the client had validated, or had to
 * validate, goes back to accepted and is sent to her again (its `sent` and `validated` steps are cleared).
 */
export function editedSystem(system: DesignSystem, edit: SystemEdit, accepted: Step): DesignSystem {
  const { sent: _sent, validated: _validated, ...kept } = system;
  const next = editOf(edit);
  return {
    ...kept,
    revision: system.revision + 1,
    state: "accepted",
    accepted,
    colors: next.colors,
    typography: next.typography,
    components: next.components,
  };
}
