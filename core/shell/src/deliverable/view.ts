import type { DeliverableItemPage, DeliverableOverview } from "@koklo/kit";
import type { DeliverableCellKind } from "@koklo/ui";
import type { ComponentType, ReactNode } from "react";

/**
 * How a module draws its deliverable in `DeliverableWindow` (KO-1303): the words and icons of its sections, the columns
 * of its lists, and its own section kinds. Every text is a message key of the module, translated with the `t` it gives.
 */
export interface DeliverableView {
  /** The module whose generated operations the window calls (`data` → `data.overview`, `data.items`…). */
  readonly module: string;
  /** The deliverable of the Framing folder it is (`data`): `Relire` opens it in the Review. */
  readonly deliverable: string;
  /** The app's name (a message key): the trail's first step and the search's scope (`Rechercher dans Données`). */
  readonly title: string;
  readonly sections: readonly DeliverableSectionView[];
  /**
   * The module's own words in Koklo's proposal dialog (KO-1305), message keys: what Koklo reads, what each depth gives
   * and an example of a line of guidance. The shell's generic words where left out.
   */
  readonly propose?: DeliverableProposeView;
  /**
   * What the client reads of it in her `Votre projet` (KO-1307), message keys: the page's title (`Vos données`) and the
   * header of her sidebar's group (`Comment l’agence le construit`). The `summary` section says where she reads it.
   */
  readonly client?: DeliverableClientView;
}

export interface DeliverableClientView {
  readonly title: string;
  readonly group: string;
  /** Its icon in her sidebar (`storage`). */
  readonly icon: string;
}

export interface DeliverableProposeView {
  /** `Koklo lit le Fonctionnel, l’idée et les données affichées des écrans.` */
  readonly reads?: string;
  /** What "L'essentiel" gives (`Au plus 8 tables…`). */
  readonly essential?: string;
  /** What "Complet" gives. */
  readonly complete?: string;
  /** The placeholder of the line of guidance. */
  readonly example?: string;
}

export interface DeliverableSectionView {
  /** The section's id, as `defineDeliverable` declares it (`tables`). */
  readonly id: string;
  /** A fixed feature: it has its icon in the sidebar (`table_chart`, `schema`). */
  readonly icon: string;
  /** Its name (`Tables`), a message key. */
  readonly title: string;
  /**
   * The line under its name on its first page (`Les tables, rangées par domaine.`), a message key. It is given the
   * section's `items` and `groups` counts (a diagram counts its item's list: `6 tables en 4 domaines`).
   */
  readonly lead?: string;
  /** A list's columns, in order; the item's title alone when left out. */
  readonly columns?: readonly DeliverableColumnView[];
  /** The title above an item's table (`Champs`), a message key. */
  readonly tableTitle?: string;
  /**
   * The label of the button that adds an item by hand (`Nouvelle table`), a message key: shown on the section's pages to
   * a person who may write, where the window is given `onCreate`.
   */
  readonly create?: string;
  /** Its items are changed by hand: their page has `Modifier`, where the window is given `onEdit`. */
  readonly editable?: boolean;
  /**
   * What an item's page shows under its sheet, drawn by the module (Technical's `Contrat généré` and the sheet's checks,
   * KO-1309). Not on the YAML view.
   */
  readonly itemDetail?: ComponentType<DeliverableItemDetailProps>;
  /**
   * The section's page is a drawing that fills the window (boards DaDonnees, DaArchi): no head, no margin, its own
   * line of tools. For a `diagram`, and for the items of a list drawn by `itemPage`.
   */
  readonly canvas?: boolean;
  /**
   * The section whose groups the sidebar lists under this one while it is open (Data's `Vue d’ensemble` lists the
   * domains of `tables`): choosing one opens this section on that group.
   */
  readonly groupsFrom?: string;
  /** A flat list whose items the sidebar lists under it while it is open (Architecture's flows). */
  readonly listItems?: boolean;
  /**
   * Draws an item's page in place of the sheet (a flow as a sequence, a decision as a page, boards DaArchiFlux and
   * DaArchiDecision). Its own `Fiche` and `YAML`.
   */
  readonly itemPage?: ComponentType<DeliverableItemPageProps>;
}

/** Where a drawn section or item page is, and how it moves (`?view=yaml` is the sheet's YAML tab). */
export interface DeliverablePlace {
  /** The group the section is open on (a domain of the diagram). */
  readonly group: string | undefined;
  /** The item selected (its sheet is open beside the drawing). */
  readonly item: string | undefined;
  readonly yaml: boolean;
}

/** Moves within the section: `null` closes what it names (`{ item: null }` closes the sheet). */
export type DeliverableGo = (
  next: { readonly group?: string | null; readonly item?: string | null; readonly yaml?: boolean },
  options?: { readonly replace?: boolean },
) => void;

/** What an item page drawn by the module receives (`DeliverableSectionView.itemPage`). */
export interface DeliverableItemPageProps {
  readonly module: string;
  readonly section: DeliverableSectionView;
  /** The item's page as `<module>.item` gave it (its data and its exact file). */
  readonly item: DeliverableItemPage;
  readonly t: DeliverableTranslate;
  readonly place: DeliverablePlace;
  readonly go: DeliverableGo;
  call<Output = unknown>(operation: string, input?: Record<string, unknown>): Promise<Output>;
  openItem(section: string, group: string | null, id: string): void;
  openSection(section: string): void;
  /** Opens another app at a path (the Data app on a table, from a component's sheet). */
  openApp(app: string, path?: string): void;
  hasApp(app: string): boolean;
  /** The window's status and actions, as for a drawn section (`DeliverableKindProps.actions`). */
  readonly actions?: ReactNode;
}

/** What an item's detail receives (`DeliverableSectionView.itemDetail`). */
export interface DeliverableItemDetailProps {
  readonly module: string;
  readonly section: DeliverableSectionView;
  /** The item's page as `<module>.item` gave it. */
  readonly item: DeliverableItemPage;
  readonly t: DeliverableTranslate;
  /** Calls one of the module's operations for the open project: `call(`contract`)` runs `technical.contract`. */
  call<Output = unknown>(operation: string, input?: Record<string, unknown>): Promise<Output>;
}

export interface DeliverableColumnView {
  /** Its header (`Rôle`), a message key. */
  readonly label: string;
  /** What its cells show: the item's key, title or summary, or the nth of the `cells` its kind gives. */
  readonly value: "id" | "title" | "summary" | number;
  /** `name`: semibold; `mono`: a key or an address; `text` (default): a muted second line. */
  readonly kind?: DeliverableCellKind;
  /**
   * A message key its cells are counted with (`{count, plural, one {# champ} other {# champs}}`), the cell being the
   * number (`8` → `8 champs`). Otherwise a cell that is one of the module's message keys is translated, any other as is.
   */
  readonly count?: string;
  /** CSS width (`180px`, `30%`); the column shares what is left when left out. */
  readonly width?: string;
}

/** A module's words: a message key and its parameters, in the reader's language. An unknown key comes back as is. */
export type DeliverableTranslate = (key: string, params?: Record<string, unknown>) => string;

/** What a section kind's component receives (a `diagram`, a `summary`; later `matrix` and `coverage`). */
export interface DeliverableKindProps {
  readonly module: string;
  readonly section: DeliverableSectionView;
  readonly overview: DeliverableOverview;
  /** The version the window reads (`0.1.0`), or undefined for every item. */
  readonly version: string | undefined;
  readonly t: DeliverableTranslate;
  /** Calls one of the module's operations for the open project: `call(`diagram`)` runs `data.diagram`. */
  call<Output = unknown>(operation: string, input?: Record<string, unknown>): Promise<Output>;
  /** Opens an item's page (`group` null for an item in none). */
  openItem(section: string, group: string | null, id: string): void;
  /** Opens another section. */
  openSection(section: string): void;
  /** Where the section is (the group it is open on, the item selected). */
  readonly place: DeliverablePlace;
  readonly go: DeliverableGo;
  /** Opens another app at a path (the Architecture app on a component, from a table's sheet). */
  openApp(app: string, path?: string): void;
  hasApp(app: string): boolean;
  /**
   * The window's status and actions (`Figé le…`, `Figer pour v0.1.0`) for a drawn section, which has no header: the
   * drawing shows them in its tools.
   */
  readonly actions?: ReactNode;
}

/**
 * The section kinds a module draws itself, by kind: the window draws `list` sections, and asks this registry for the
 * others. A kind nobody draws says so in its page, it never breaks the window.
 */
export type DeliverableKinds = Readonly<
  Partial<
    Record<"diagram" | "summary" | "matrix" | "coverage", ComponentType<DeliverableKindProps>>
  >
>;

/** Declares a module's view, checked by TypeScript. */
export function defineDeliverableView<const View extends DeliverableView>(view: View): View {
  return view;
}

/**
 * A module's bound catalog (`bindMessages(dataMessages, locale)`) as the window's `t`: `m[key](params)`, the key itself
 * when the catalog has none.
 */
export function deliverableTranslate(messages: object): DeliverableTranslate {
  const table = messages as Record<
    string,
    ((params?: Record<string, unknown>) => string) | undefined
  >;
  return (key, params) => table[key]?.(params ?? {}) ?? key;
}
