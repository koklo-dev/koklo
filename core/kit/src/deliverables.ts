/**
 * The deliverables of a version's framing folder, in the order of the boards (FinCadrageDossier*), and the fixed look of
 * each one. Every app that shows them (the Framing folder, the Review, later the Versions page) draws them alike, so
 * they live in the Kit rather than in one of those modules.
 */
export const DELIVERABLES = [
  "functional",
  "data",
  "architecture",
  "technical",
  "security",
  "design",
  "quality",
  "versions",
] as const;
export type Deliverable = (typeof DELIVERABLES)[number];

/** Each deliverable's icon (Material Symbols Rounded) and colour (the bottom of its tile's gradient), from the boards. */
export const DELIVERABLE_LOOKS: Readonly<
  Record<Deliverable, { readonly icon: string; readonly color: string }>
> = {
  functional: { icon: "checklist", color: "#1e40af" },
  data: { icon: "database", color: "#c2410c" },
  architecture: { icon: "account_tree", color: "#3f4a5a" },
  technical: { icon: "terminal", color: "#262a33" },
  security: { icon: "shield", color: "#047857" },
  design: { icon: "palette", color: "#e11d48" },
  quality: { icon: "fact_check", color: "#0e7490" },
  versions: { icon: "sell", color: "#d9363e" },
};
