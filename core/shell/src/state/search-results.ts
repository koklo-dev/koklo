import type { ShellSearchGroup } from "../types.ts";
import type { DesktopApp } from "./desktop-catalog.ts";

export type SearchOption =
  | {
      readonly kind: "app";
      readonly id: string;
      readonly entry: DesktopApp;
      readonly title: string;
    }
  | {
      readonly kind: "item";
      readonly id: string;
      readonly entry: DesktopApp;
      readonly title: string;
      readonly detail: string | null;
      readonly icon: string | null;
      readonly path: string;
    }
  | { readonly kind: "koklo"; readonly id: string; readonly query: string };

export interface SearchSection {
  readonly id: string;
  /** `apps`, a module id, or `koklo`: the component titles it. */
  readonly source: string;
  readonly options: readonly SearchOption[];
}

/** Lower case, without accents: "Créneau" matches "creneau". */
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();
}

export interface SearchSectionsInput {
  readonly query: string;
  /** The desktop's apps and their titles in the reader's language. */
  readonly apps: readonly { readonly entry: DesktopApp; readonly title: string }[];
  /** The modules' results, in the order they answered. */
  readonly groups: readonly ShellSearchGroup[];
  /** The app that opens a result: results of an app the person cannot open are left out. */
  find(key: string): DesktopApp | undefined;
}

/**
 * The sections of search ⌘K (FinRecherche): the apps whose name matches (all of them before typing), then one
 * section per module that answered, then "Ask Koklo" with the words typed.
 */
export function searchSections(input: SearchSectionsInput): SearchSection[] {
  const query = input.query.trim();
  const folded = foldText(query);
  const apps = input.apps
    .filter((app) => folded === "" || foldText(app.title).includes(folded))
    .map(
      (app): SearchOption => ({
        kind: "app",
        id: `app:${app.entry.key}`,
        entry: app.entry,
        title: app.title,
      }),
    );
  const sections: SearchSection[] =
    apps.length > 0 ? [{ id: "apps", source: "apps", options: apps }] : [];
  if (query === "") return sections;
  for (const group of input.groups) {
    const options = group.items.flatMap((item): SearchOption[] => {
      const entry = input.find(item.app);
      if (!entry) return [];
      return [
        {
          kind: "item",
          id: `item:${group.module}:${item.id}`,
          entry,
          title: item.title,
          detail: item.detail ?? null,
          icon: item.icon ?? null,
          path: item.path ?? "/",
        },
      ];
    });
    if (options.length > 0) {
      sections.push({ id: `module:${group.module}`, source: group.module, options });
    }
  }
  sections.push({
    id: "koklo",
    source: "koklo",
    options: [{ kind: "koklo", id: "koklo", query }],
  });
  return sections;
}
