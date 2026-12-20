import { type AnyModule, defineApp, defineModule, type Translate } from "@koklo/kit";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { shellMessagesFor } from "../i18n.ts";
import { describeSync } from "../state/sync-view.ts";
import type { ShellConflict, ShellSyncStatus } from "../types.ts";
import { ConflictList } from "./conflict-list.tsx";
import { Shell, type ShellProps } from "./shell.tsx";

const translate: Translate = (key) => (typeof key === "string" ? key : key.key);

const conflictsModule: AnyModule = defineModule({
  id: "sync",
  name: "Sync",
  color: "#0d9488",
  spaces: ["product"],
  permissions: ["sync.read"],
  operations: [],
  apps: [
    defineApp({
      id: "sync",
      title: "sync.app.title",
      icon: "sync",
      permission: "sync.read",
      routes: [{ path: "/", load: () => Promise.resolve({ default: () => null }) }],
      sidebar: [],
    }),
  ],
});

const upToDate: ShellSyncStatus = {
  status: "idle",
  pending: 0,
  conflicts: 0,
  committedSha: "0123456789abcdef",
  lastError: null,
  retryAt: null,
  commitUrl: "https://github.com/lune/site/commit/0123456789abcdef",
};

function renderShell(props: Partial<ShellProps>, children?: ShellProps["children"]) {
  const onWindowsChange = vi.fn();
  render(
    <Shell
      locale="en"
      modules={[conflictsModule]}
      translate={translate}
      personId="awa"
      storage={null}
      windows={{}}
      onWindowsChange={onWindowsChange}
      {...props}
    >
      {children}
    </Shell>,
  );
  return { onWindowsChange };
}

describe("the sync state in the top bar (KO-019)", () => {
  const m = shellMessagesFor("en");

  it.each([
    ["fr-FR", 0, "0 conflit à résoudre"],
    ["fr-FR", 1, "1 conflit à résoudre"],
    ["fr-FR", 3, "3 conflits à résoudre"],
    ["en-US", 0, "0 conflicts to resolve"],
    ["en-US", 1, "1 conflict to resolve"],
    ["en-US", 3, "3 conflicts to resolve"],
  ])("in %s, %i gives “%s” (plural forms, KO-013)", (locale, count, text) => {
    expect(shellMessagesFor(locale)["shell.sync.conflicts"]({ count })).toBe(text);
  });

  it("says the most urgent state first, with the action it needs", () => {
    expect(describeSync({ ...upToDate, conflicts: 2, status: "blocked" }, 0, m)).toEqual({
      tone: "warn",
      label: "2 conflicts to resolve",
      action: "conflicts",
    });
    expect(describeSync({ ...upToDate, status: "blocked", lastError: null }, 0, m)).toEqual({
      tone: "error",
      label: "Sync blocked: GitHub refuses access",
      action: "retry",
    });
    const retryAt = new Date(30_000).toISOString();
    expect(describeSync({ ...upToDate, status: "retrying", retryAt }, 0, m).label).toBe(
      "Waiting for GitHub, retrying in 30 s",
    );
    expect(describeSync({ ...upToDate, status: "syncing" }, 0, m).tone).toBe("busy");
    expect(describeSync({ ...upToDate, pending: 1 }, 0, m).label).toBe("Saved");
    expect(describeSync(upToDate, 0, m).label).toBe("Up to date · 0123456");
  });

  const syncOf = (status: ShellSyncStatus | undefined, onRetry = vi.fn()) => ({
    status,
    onRetry,
    conflictsApp: "sync",
  });
  const state = () => document.querySelector<HTMLElement>(".ko-shell-sync");

  it("links the last commit once up to date", () => {
    renderShell({ sync: syncOf(upToDate) });
    expect(state()?.getAttribute("role")).toBe("status");
    const link = within(state() as HTMLElement).getByRole("link", { name: "Up to date · 0123456" });
    expect(link.getAttribute("href")).toBe(upToDate.commitUrl);
  });

  it("retries a failed sync", () => {
    const onRetry = vi.fn();
    renderShell({ sync: syncOf({ ...upToDate, status: "blocked" }, onRetry) });
    fireEvent.click(within(state() as HTMLElement).getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("opens the app that settles conflicts", () => {
    const { onWindowsChange } = renderShell({ sync: syncOf({ ...upToDate, conflicts: 1 }) });
    fireEvent.click(within(state() as HTMLElement).getByRole("button", { name: "Show" }));
    expect(onWindowsChange).toHaveBeenCalledWith(expect.objectContaining({ w: "sync" }));
  });

  it("shows nothing while the state loads", () => {
    renderShell({ sync: syncOf(undefined) });
    expect(state()).toBeNull();
  });
});

describe("settling conflicts (KO-019)", () => {
  const conflict: ShellConflict = {
    id: "c1",
    key: "F-003",
    title: "Réserver",
    fields: ["titre"],
    ours: { titre: "Réserver un créneau" },
    theirs: null,
    theirsSha: "fedcba9876543210",
  };

  it("compares each field and saves the choice", () => {
    const onResolve = vi.fn();
    renderShell({}, <ConflictList conflicts={[conflict]} onResolve={onResolve} />);
    const card = screen.getByRole("article", { name: "F-003" });
    expect(within(card).getByText("F-003 · Réserver")).toBeTruthy();
    expect(within(card).getByText("GitHub fedcba9")).toBeTruthy();
    const row = within(card).getByRole("row", { name: /titre/ });
    expect(
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["Réserver un créneau", "Deleted"]);
    fireEvent.click(within(card).getByRole("button", { name: "Keep GitHub" }));
    expect(onResolve).toHaveBeenCalledWith(conflict, "theirs");
  });

  it("words the same choice for two people saving one text, with no git commit to name", () => {
    const onResolve = vi.fn();
    const page: ShellConflict = {
      id: "besoin",
      key: "Le besoin",
      fields: ["contentMd"],
      ours: { contentMd: "Mon texte" },
      theirs: { contentMd: "Son texte" },
      theirsSha: "",
    };
    renderShell(
      {},
      <ConflictList
        conflicts={[page]}
        onResolve={onResolve}
        labels={{
          ours: "Votre texte",
          theirs: "Texte enregistré",
          keepOurs: "Garder le mien",
          keepTheirs: "Garder l’autre",
          fields: { contentMd: "Texte" },
        }}
      />,
    );
    const card = screen.getByRole("article", { name: "Le besoin" });
    expect(within(card).queryByText(/GitHub/)).toBeNull();
    expect(
      within(card)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Field", "Votre texte", "Texte enregistré"]);
    const row = within(card).getByRole("row", { name: /Mon texte/ });
    expect(
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["Mon texte", "Son texte"]);
    fireEvent.click(within(card).getByRole("button", { name: "Garder le mien" }));
    expect(onResolve).toHaveBeenCalledWith(page, "ours");
  });

  it("says when Koklo and GitHub agree", () => {
    renderShell({}, <ConflictList conflicts={[]} onResolve={vi.fn()} />);
    expect(
      screen.getByRole("heading", { name: "No conflicts. Koklo and GitHub agree." }),
    ).toBeTruthy();
  });
});
