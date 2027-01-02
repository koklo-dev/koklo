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
import { InvitationPage } from "./account/invitation.tsx";
import { invitationSearch } from "./account/invitation-search.ts";
import { LegalPage } from "./legal/legal-page.tsx";
import { LEGAL_ROUTES } from "./legal/routes.ts";
import { browserTimeZone } from "./lib/api.ts";
import { applyDocumentLocale, browserLocale, LocaleProvider } from "./lib/i18n.tsx";
import { unescapeSearchKeys } from "./lib/search.ts";
import { retryDelayOf, retryQuery } from "./lib/shared-reads.ts";

// A read refused by the rate limit is tried again after the delay the API asks for, twice at most (KO-1280).
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: retryQuery,
      retryDelay: retryDelayOf,
    },
  },
});

const rootRoute = createRootRoute({ component: Outlet });

const desktopSearch = z.object({
  p: z.string().optional(),
  w: z.string().optional(),
  f: z.string().optional(),
  /** The page of the window in front, for an app that keeps it in the address. */
  at: z.string().optional(),
  /** The new project window: `new` for its form, a project's id for the steps of its creation (KO-106). */
  np: z.string().optional(),
  /** Result of the return from GitHub after the app is installed. */
  github: z.string().optional(),
  /** Why a sign-in came back (Better Auth's `?error=`): a link used twice, GitHub cancelled or down (KO-101). */
  error: z.string().optional(),
  /** Set on the return of a GitHub link started in Settings: only then does `error` mean "could not link" (KO-101). */
  link: z.string().optional(),
});

/** The URL says which project is open, which windows and which one has focus: a link reopens the same desktop. */
const desktopRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  validateSearch: (search: Record<string, unknown>) =>
    desktopSearch.parse(unescapeSearchKeys(search)),
  component: Gate,
});

/** The page of an invitation's link (KO-303): public, before or after the sign-in. */
const invitationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invitation/$invitationId",
  validateSearch: (search: Record<string, unknown>) => invitationSearch.parse(search),
  component: function InvitationRoute() {
    const { invitationId } = invitationRoute.useParams();
    return <InvitationPage invitationId={invitationId} />;
  },
});

/** The privacy notice and the legal notice (KO-309): public, stable addresses, in French or English (`?lang=`). */
const legalSearch = (search: Record<string, unknown>) =>
  z.object({ lang: z.enum(["fr", "en"]).optional().catch(undefined) }).parse(search);
const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: LEGAL_ROUTES.privacy,
  validateSearch: legalSearch,
  component: function PrivacyRoute() {
    return <LegalPage kind="privacy" lang={privacyRoute.useSearch().lang} />;
  },
});
const legalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: LEGAL_ROUTES.legal,
  validateSearch: legalSearch,
  component: function LegalNoticeRoute() {
    return <LegalPage kind="legal" lang={legalRoute.useSearch().lang} />;
  },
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
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/dev/sign-in",
          component: lazyRouteComponent(() => import("./dev/sign-in-page.tsx"), "SignInPage"),
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/dev/language",
          component: lazyRouteComponent(() => import("./dev/language-page.tsx"), "LanguagePage"),
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/dev/organization",
          component: lazyRouteComponent(
            () => import("./dev/organization-page.tsx"),
            "OrganizationPage",
          ),
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/dev/ai-key",
          component: lazyRouteComponent(() => import("./dev/ai-key-page.tsx"), "AiKeyPage"),
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/dev/propose",
          component: lazyRouteComponent(() => import("./dev/propose-page.tsx"), "ProposePage"),
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/dev/invitation",
          component: lazyRouteComponent(
            () => import("./dev/invitation-page.tsx"),
            "InvitationDemoPage",
          ),
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/dev/welcome",
          component: lazyRouteComponent(() => import("./dev/welcome-page.tsx"), "WelcomePage"),
        }),
      ]
    : [];

const router = createRouter({
  routeTree: rootRoute.addChildren([
    desktopRoute,
    invitationRoute,
    privacyRoute,
    legalRoute,
    ...devRoutes,
  ]),
});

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
      {/* Dates and amounts in the reader's formats (KO-023); the gate switches to her confirmed ones (KO-110). */}
      <FormatProvider locale={locale} timeZone={browserTimeZone()}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </FormatProvider>
    </LocaleProvider>
  </StrictMode>,
);
