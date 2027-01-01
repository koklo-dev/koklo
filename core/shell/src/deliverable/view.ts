import type { DeliverableItemPage, DeliverableOverview } from "@koklo/kit";
import type { DeliverableCellKind } from "@koklo/ui";
import type { ComponentType } from "react";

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
