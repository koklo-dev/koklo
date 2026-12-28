import type { bindMessages } from "@koklo/kit";
import type { functionalMessages } from "../../messages.ts";

export type Messages = ReturnType<typeof bindMessages<typeof functionalMessages>>;

export const paginationLabels = (m: Messages, navigation: string) => ({
  navigation,
  previous: m["functional.page.previous"](),
  next: m["functional.page.next"](),
  page: (page: number) => m["functional.page.page"]({ page }),
});

/** `v0.2.0`, or "Later". */
export const versionLabel = (m: Messages, number: string | null) =>
  number === null ? m["functional.version.later"]() : `v${number}`;
