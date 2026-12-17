import type { DesktopPlacement, LoadComponent } from "./app.ts";

export const WIDGET_SIZES = ["small", "medium", "large"] as const;
export type WidgetSize = (typeof WIDGET_SIZES)[number];

export interface WidgetEmptyState {
  /** Message key shown when there is nothing to show yet. */
  readonly message: string;
  /** Optional call to action, e.g. a button that opens the app that fills the widget. */
  readonly action?: { readonly label: string; readonly route: string };
}

export interface WidgetDefinition {
  readonly id: string;
  /** Message key. */
  readonly title: string;
  /** Material Symbols Rounded icon shown before the title ("inbox"); none when left out. */
  readonly icon?: string;
  readonly sizes: readonly WidgetSize[];
  /** One of `sizes`; defaults to the first one. */
  readonly defaultSize?: WidgetSize;
  /** All of them are needed to place the widget on a desktop. */
  readonly permissions: readonly string[];
  readonly emptyState: WidgetEmptyState;
  /** Where the widget goes on the desktop; `{ page: "journey" }` when left out. */
  readonly desktop?: DesktopPlacement;
  readonly load: LoadComponent;
}

export interface Widget extends WidgetDefinition {
  readonly kind: "widget";
}

export function defineWidget<const Definition extends WidgetDefinition>(
  definition: Definition,
): Definition & { readonly kind: "widget" } {
  return Object.freeze({ ...definition, kind: "widget" as const });
}
