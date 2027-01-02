import type { bindMessages } from "@koklo/kit";
import type { deliveryMessages } from "../../messages.ts";

export type Messages = ReturnType<typeof bindMessages<typeof deliveryMessages>>;

/**
 * An environment's name as the reader reads it: the team's own words, or Koklo's default (`Test`, `Production`) in the
 * reader's language.
 */
export function environmentName(
  m: Messages,
  environment: { readonly name: string; readonly named: "team" | "koklo" },
): string {
  if (environment.named === "koklo" && environment.name in m) {
    return (m as unknown as Record<string, () => string>)[environment.name]?.() ?? environment.name;
  }
  return environment.name;
}

/** The client as the pages name her: her first name, else "la cliente". */
export const clientName = (m: Messages, client: string | null): string =>
  client ?? m["delivery.client.word"]();

/** The pager's words. */
export function pagerLabels(m: Messages) {
  return {
    navigation: m["delivery.pager.navigation"](),
    previous: m["delivery.pager.previous"](),
    next: m["delivery.pager.next"](),
    page: (page: number) => m["delivery.pager.page"]({ page }),
  };
}

/** `https://` in front of an address, for a link. */
export const hrefOf = (address: string): string =>
  /^https?:\/\//i.test(address) ? address : `https://${address}`;

/** The routes of the window. */
export const OVERVIEW_ROUTE = "/";
export const HISTORY_ROUTE = "/history";
export const WIRING_ROUTE = "/wiring";
export const goLiveRoute = (version: string) => `/go-live/${encodeURIComponent(version)}`;

export type Page = "overview" | "history" | "wiring" | { readonly goLive: string };

/** The page a path asks for; the overview for any other. */
export function pageOf(path: string): Page {
  const asked = path.split("?")[0] ?? "";
  if (asked === HISTORY_ROUTE) return "history";
  if (asked === WIRING_ROUTE) return "wiring";
  const version = /^\/go-live\/v?(\d+\.\d+\.\d+)$/.exec(asked)?.[1];
  return version ? { goLive: version } : "overview";
}
