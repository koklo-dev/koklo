import type { AppRoute, AppView } from "@koklo/kit";

export interface MatchedRoute {
  readonly route: AppRoute;
  readonly params: Readonly<Record<string, string>>;
}

const segments = (path: string) => path.split("/").filter(Boolean);

/** Matches a window's path against one route path, where `$name` segments capture a parameter. */
export function matchPath(pattern: string, path: string): Record<string, string> | undefined {
  const expected = segments(pattern);
  // What follows "?" is the screen's own (a page, a filter): it takes no part in the route.
  const actual = segments(path.split("?")[0] ?? "");
  if (expected.length !== actual.length) return undefined;
  const params: Record<string, string> = {};
  for (const [index, part] of expected.entries()) {
    const value = actual[index] as string;
    if (part.startsWith("$")) {
      try {
        params[part.slice(1)] = decodeURIComponent(value);
      } catch {
        // A hand-typed address with a broken "%" matches nothing.
        return undefined;
      }
    } else if (part !== value) return undefined;
  }
  return params;
}

/** Where a window opens: the page it names (`start`), else its first sidebar entry, else its first route. */
export function startPath(view: AppView): string {
  return view.start ?? view.sidebar[0]?.route ?? view.routes[0]?.path ?? "/";
}

/** A path from the address, kept only if a route matches it: else the window opens on its start page. */
export function pageOrStart(view: AppView, path: string | undefined): string {
  return path !== undefined && view.routes.some((route) => matchPath(route.path, path))
    ? path
    : startPath(view);
}

/** The route shown for a path; an unknown path falls back to the start route rather than an empty window. */
export function resolveRoute(view: AppView, path: string): MatchedRoute | undefined {
  for (const route of view.routes) {
    const params = matchPath(route.path, path);
    if (params) return { route, params };
  }
  const start = startPath(view);
  const fallback = view.routes.find((route) => matchPath(route.path, start)) ?? view.routes[0];
  return fallback ? { route: fallback, params: {} } : undefined;
}
