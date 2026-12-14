import type { WidgetSize } from "@koklo/kit";
import type { ReactNode } from "react";

/** Props of the component a module's route loads (`export default`), rendered inside its window. */
export interface AppWindowProps {
  /** The window's app key, as in the URL. */
  readonly appKey: string;
  /** The path inside the window, such as `/sprints/2`. */
  readonly path: string;
  /** Parameters captured by `$name` segments of the route. */
  readonly params: Readonly<Record<string, string>>;
  /** Goes to another path of the same window. */
  navigate(path: string): void;
}

/** Props of a widget's component (`export default`). */
export interface WidgetProps {
  readonly size: WidgetSize;
  /** The widget's empty state, translated: the widget shows it with `EmptyState` when it has nothing yet. */
  readonly emptyState: { readonly message: string; readonly actionLabel?: string };
  /** Opens the window the empty state's action points to. */
  openEmptyStateAction(): void;
}

/** An option of a breadcrumb step that switches (another organization, another project). */
export interface CrumbOption {
  readonly id: string;
  readonly label: string;
  readonly selected?: boolean;
  onSelect(): void;
}

/** One step of the breadcrumb in the top bar, from the organization down to the project. */
export interface Crumb {
  readonly id: string;
  readonly label: string;
  /** Opens something about this step (the project's info), when there is nothing to switch. */
  readonly onSelect?: () => void;
  /** Choices shown in a menu under the step. */
  readonly options?: readonly CrumbOption[];
  /** Accessible name when the label alone is not enough ("Atelier Lumière, change organization"). */
  readonly ariaLabel?: string;
}

/** Extra layers a host or a later ticket plugs into the desktop (search, notifications, banners). */
export type ShellSlot = ReactNode;
