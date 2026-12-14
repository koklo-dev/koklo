import "@fontsource/instrument-sans/400.css";
import "@fontsource/instrument-sans/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@koklo/ui/styles.css";
import "@koklo/shell/styles.css";
import "./styles.css";
import { FormatProvider } from "@koklo/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { z } from "zod";
import { Gate } from "./account/gate.tsx";
import { browserTimeZone } from "./lib/api.ts";
import { applyDocumentLocale, browserLocale, LocaleProvider } from "./lib/i18n.tsx";
import { unescapeSearchKeys } from "./lib/search.ts";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } },
});

const rootRoute = createRootRoute({ component: Outlet });

const desktopSearch = z.object({
  p: z.string().optional(),
  w: z.string().optional(),
  f: z.string().optional(),
  /** Résultat du retour de GitHub après l'installation de l'application. */
  github: z.string().optional(),
});

/** L'URL dit quel projet est ouvert, quelles fenêtres et laquelle a la main : un lien rouvre le même bureau. */
const desktopRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (search: Record<string, unknown>) =>
    desktopSearch.parse(unescapeSearchKeys(search)),
  component: Gate,
});

/**
 * Every @koklo/ui component in light and dark mode (KO-009) and the desktop fed by demo modules (KO-010).
 * Development only: absent from production builds, except the one the screen comparison builds for itself with
 * `VITE_KOKLO_DEV_PAGES=1` (KO-014), so the boards are compared with production CSS.
 */
const devRoutes =
  import.meta.env.DEV || import.meta.env.VITE_KOKLO_DEV_PAGES === "1"
    ? [
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/dev/ui",
          component: lazyRouteComponent(() => import("./dev/ui-page.tsx"), "UiPage"),
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/dev/shell",
          component: lazyRouteComponent(() => import("./dev/shell-page.tsx"), "ShellPage"),
        }),
      ]
    : [];

const router = createRouter({ routeTree: rootRoute.addChildren([desktopRoute, ...devRoutes]) });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const locale = browserLocale();
applyDocumentLocale(locale);

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element in index.html");
createRoot(root).render(
  <StrictMode>
    <LocaleProvider locale={locale}>
      {/* Dates and amounts in the reader's formats (KO-023); the person's saved time zone arrives with KO-110. */}
      <FormatProvider locale={locale} timeZone={browserTimeZone()}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </FormatProvider>
    </LocaleProvider>
  </StrictMode>,
);
