import type { AppColor } from "@koklo/ui";
import { useMemo } from "react";
import { useMessages, type WebMessageKey, type WebMessages } from "../lib/i18n.tsx";

/**
 * Sample data for the /dev/ui page, taken from the demo sheet (FinFiche). Development only, but its texts still go
 * through the web message catalogs (`web.devUi.*`), like every screen (KO-013).
 */
export interface DemoFeature {
  id: string;
  name: string;
  version: string;
  change: "new" | "changed" | "retired" | null;
}

const featureNames: WebMessageKey[] = [
  "web.devUi.feature.sample1",
  "web.devUi.feature.sample2",
  "web.devUi.feature.sample3",
  "web.devUi.feature.sample4",
  "web.devUi.feature.sample5",
  "web.devUi.feature.sample6",
  "web.devUi.feature.sample7",
  "web.devUi.feature.sample8",
];
const changes: DemoFeature["change"][] = ["new", "changed", null, null, "retired", null];

function demoFeatures(m: WebMessages): DemoFeature[] {
  return Array.from({ length: 24 }, (_, index) => {
    const key = featureNames[index % featureNames.length];
    return {
      id: `F-${String(index + 1).padStart(3, "0")}`,
      name: key ? m[key]() : "",
      version: index < 18 ? "v0.1.0" : "v0.2.0",
      change: changes[index % changes.length] ?? null,
    };
  });
}

/** One colour per app, as on the boards; purple stays with Koklo. */
const apps: { name: WebMessageKey; color: AppColor; icon: string }[] = [
  { name: "web.devUi.app.idea", color: "yellow", icon: "lightbulb" },
  { name: "web.devUi.app.review", color: "blue", icon: "rate_review" },
  { name: "web.devUi.app.versions", color: "red", icon: "sell" },
  { name: "web.devUi.app.tickets", color: "orange", icon: "confirmation_number" },
  { name: "web.devUi.app.acceptance", color: "green", icon: "rocket_launch" },
  { name: "web.devUi.app.delivery", color: "teal", icon: "cloud_done" },
  { name: "web.devUi.app.team", color: "pink", icon: "group" },
  { name: "web.devUi.app.quality", color: "cyan", icon: "fact_check" },
];

function pageText(m: WebMessages) {
  return {
    title: m["web.devUi.page.title"](),
    lead: m["web.devUi.page.lead"](),
    light: m["web.devUi.theme.light"](),
    dark: m["web.devUi.theme.dark"](),
    sections: {
      buttons: m["web.devUi.section.buttons"](),
      badges: m["web.devUi.section.badges"](),
      table: m["web.devUi.section.table"](),
      search: m["web.devUi.section.search"](),
      empty: m["web.devUi.section.empty"](),
      error: m["web.devUi.section.error"](),
      loading: m["web.devUi.section.loading"](),
      proposal: m["web.devUi.section.proposal"](),
      dialog: m["web.devUi.section.dialog"](),
      tabs: m["web.devUi.section.tabs"](),
      menu: m["web.devUi.section.menu"](),
      apps: m["web.devUi.section.apps"](),
    },
  };
}

function componentText(m: WebMessages) {
  return {
    buttons: {
      primary: m["web.devUi.buttons.primary"](),
      koklo: m["web.devUi.buttons.koklo"](),
      secondary: m["web.devUi.buttons.secondary"](),
      quiet: m["web.devUi.buttons.quiet"](),
      danger: m["web.devUi.buttons.danger"](),
      close: m["web.devUi.buttons.close"](),
      more: m["web.devUi.buttons.more"](),
    },
    badges: {
      new: m["web.devUi.badges.new"](),
      changed: m["web.devUi.badges.changed"](),
      retired: m["web.devUi.badges.retired"](),
      neutral: m["web.devUi.badges.neutral"](),
    },
    table: {
      label: m["web.devUi.table.label"](),
      id: m["web.devUi.table.id"](),
      name: m["web.devUi.table.name"](),
      version: m["web.devUi.table.version"](),
      change: m["web.devUi.table.change"](),
      opened: (id: string) => m["web.devUi.table.opened"]({ id }),
    },
    pagination: {
      navigation: (scope: string) => m["web.devUi.pagination.navigation"]({ scope }),
      previous: m["web.devUi.pagination.previous"](),
      next: m["web.devUi.pagination.next"](),
      page: (page: number) => m["web.devUi.pagination.page"]({ page }),
      range: ({ from, to, total }: { from: number; to: number; total: number }) =>
        m["web.devUi.pagination.range"]({ from, to, total }),
    },
    search: {
      label: (scope: string) => m["web.devUi.search.label"]({ scope }),
      placeholder: m["web.devUi.search.placeholder"](),
      clear: m["web.devUi.search.clear"](),
      sample: m["web.devUi.search.sample"](),
      noResult: (query: string) => m["web.devUi.search.noResult"]({ query }),
      noResultLead: m["web.devUi.search.noResultLead"](),
      ask: m["web.devUi.search.ask"](),
      clearShort: m["web.devUi.search.clearShort"](),
    },
  };
}

function stateText(m: WebMessages) {
  return {
    empty: {
      title: m["web.devUi.empty.title"](),
      description: m["web.devUi.empty.description"](),
      generate: m["web.devUi.empty.generate"](),
      manual: m["web.devUi.empty.manual"](),
    },
    error: {
      title: m["web.devUi.error.title"](),
      description: m["web.devUi.error.description"](),
      retry: m["web.devUi.error.retry"](),
    },
    loading: m["web.devUi.loading.tickets"](),
    proposal: {
      context: m["web.devUi.proposal.context"](),
      kind: m["web.devUi.proposal.kind"](),
      body: m["web.devUi.proposal.body"](),
      reason: m["web.devUi.proposal.reason"](),
      note: m["web.devUi.proposal.note"](),
      labels: {
        dismiss: m["web.devUi.proposal.dismiss"](),
        edit: m["web.devUi.proposal.edit"](),
        accept: m["web.devUi.proposal.accept"](),
        why: m["web.devUi.proposal.why"](),
      },
    },
  };
}

function overlayText(m: WebMessages) {
  return {
    dialog: {
      open: m["web.devUi.dialog.open"](),
      title: m["web.devUi.dialog.title"](),
      description: m["web.devUi.dialog.description"](),
      confirm: m["web.devUi.dialog.confirm"](),
      cancel: m["web.devUi.dialog.cancel"](),
    },
    tabs: {
      view: m["web.devUi.tabs.view"](),
      sheet: m["web.devUi.tabs.sheet"](),
      yaml: m["web.devUi.tabs.yaml"](),
      sheetBody: m["web.devUi.tabs.sheetBody"](),
      yamlBody: m["web.devUi.tabs.yamlBody"](),
      ticket: m["web.devUi.tabs.ticket"](),
      build: m["web.devUi.tabs.build"](),
      session: m["web.devUi.tabs.session"](),
      pullRequest: m["web.devUi.tabs.pullRequest"](),
      history: m["web.devUi.tabs.history"](),
      compare: m["web.devUi.tabs.compare"](),
      sideBySide: m["web.devUi.tabs.sideBySide"](),
      overlay: m["web.devUi.tabs.overlay"](),
    },
    menu: {
      environment: (current: string) => m["web.devUi.menu.environment"]({ current }),
      staging: m["web.devUi.menu.staging"](),
      production: m["web.devUi.menu.production"](),
      local: m["web.devUi.menu.local"](),
      untracked: m["web.devUi.menu.untracked"](),
    },
  };
}

function demoText(m: WebMessages) {
  return { ...pageText(m), ...componentText(m), ...stateText(m), ...overlayText(m) };
}

export type DemoText = ReturnType<typeof demoText>;

/** The page's texts and sample rows in the reader's language. */
export function useDemoContent(): {
  text: DemoText;
  features: DemoFeature[];
  apps: { name: string; color: AppColor; icon: string }[];
} {
  const m = useMessages();
  return useMemo(
    () => ({
      text: demoText(m),
      features: demoFeatures(m),
      apps: apps.map((app) => ({ ...app, name: m[app.name]() })),
    }),
    [m],
  );
}
