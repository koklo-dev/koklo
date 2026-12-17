import type { ShellAppStatus, ShellSearchGroup } from "../types.ts";
import type { DesktopApp } from "./desktop-catalog.ts";

export type SearchOption =
  | {
      readonly kind: "app";
      readonly id: string;
      readonly entry: DesktopApp;
      readonly title: string;
      /** The app's stage line ("Sprint 2 · 9 sur 14 terminés"), when the project gives one. */
      readonly detail: string | null;
    }
  | {
      readonly kind: "item";
      readonly id: string;
      readonly entry: DesktopApp;
      readonly title: string;
      readonly detail: string | null;
      readonly icon: string | null;
      /** The tile's colour when the item has its own (a deliverable of a folder app); the app's otherwise. */
      readonly color: string | null;
      readonly path: string;
    }
  | { readonly kind: "koklo"; readonly id: string; readonly query: string };

export interface SearchSection {
  readonly id: string;
  /** `apps`, `project` (every module's results) or `koklo`: the component titles it. */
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
  /**
   * Each app's stage line, by app key; the apps marked `current` are suggested, in this order, when the query names
   * no app.
   */
  readonly status?: Readonly<Record<string, ShellAppStatus>>;
  /** The app that opens a result: results of an app the person cannot open are left out. */
  find(key: string): DesktopApp | undefined;
}

/**
 * The sections of search ⌘K (FinRecherche): the apps whose name matches (all of them before typing, the project's
 * current apps when the query names none), then every module's results in one "In the project" section, then
 * "Ask Koklo" with the words typed.
 */
export function searchSections(input: SearchSectionsInput): SearchSection[] {
  const query = input.query.trim();
  const folded = foldText(query);
  const status = input.status ?? {};
  const appOption = (app: SearchSectionsInput["apps"][number]): SearchOption => ({
    kind: "app",
    id: `app:${app.entry.key}`,
    entry: app.entry,
    title: app.title,
    detail: status[app.entry.key]?.line ?? null,
  });
  const named = input.apps.filter((app) => folded === "" || foldText(app.title).includes(folded));
  // The current apps come in the host's order: the one the project is busiest in first.
  const current = Object.entries(status).flatMap(([key, line]) => {
    const app = line.current
      ? input.apps.find((candidate) => candidate.entry.key === key)
      : undefined;
    return app ? [app] : [];
  });
  const apps = (named.length > 0 || query === "" ? named : current).map(appOption);
  const sections: SearchSection[] =
    apps.length > 0 ? [{ id: "apps", source: "apps", options: apps }] : [];
  if (query === "") return sections;
  const found = input.groups.flatMap((group) =>
    group.items.flatMap((item): SearchOption[] => {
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
          color: item.color ?? null,
          path: item.path ?? "/",
        },
      ];
    }),
  );
  if (found.length > 0) sections.push({ id: "project", source: "project", options: found });
  sections.push({
    id: "koklo",
    source: "koklo",
    options: [{ kind: "koklo", id: "koklo", query }],
  });
  return sections;
}
