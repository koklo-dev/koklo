// @vitest-environment jsdom
import { createTranslator, defineApp, defineModule, kitMessages } from "@koklo/kit";
import { type ModuleHost, Shell, type ShellProps } from "@koklo/shell";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { framing, framingMessages, framingOf } from "../koklo.module.ts";
import type { FramingDeliverable } from "../src/domain/deliverables.ts";
import type { FramingOverview } from "../src/operations/overview.ts";

afterEach(cleanup);

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof window.matchMedia;

const overview = (
  stored: Record<string, string> = {},
  started: FramingDeliverable[] = [],
  toReview = 0,
): FramingOverview => ({
  version: { number: "0.1.0", state: "framing", signed: false },
  canManage: false,
  client: null,
  toReview,
  functional: null,
  toFrame: [],
  ...framingOf({
    stored: Object.entries(stored).map(([deliverable, state]) => ({ deliverable, state })),
    started: new Set(started),
    versionState: "framing",
  }),
});

function Desktop({
  host,
  translate,
  overrides,
}: {
  host: ModuleHost;
  translate: ShellProps["translate"];
  overrides: Partial<ShellProps>;
}) {
  const [windows, setWindows] = useState<ShellProps["windows"]>(overrides.windows ?? {});
  return (
    <Shell
      locale="fr"
      modules={[framing]}
      translate={translate}
      host={host}
      personId="awa"
      storage={null}
      {...overrides}
      windows={windows}
      onWindowsChange={setWindows}
    />
  );
}

function desktop(answer: () => Promise<unknown>, props: Partial<ShellProps> = {}) {
  const call = vi.fn(answer);
  const host = { projectId: "p1", call, can: () => true } as unknown as ModuleHost;
  const translate = createTranslator([kitMessages, framingMessages]).forLocale("fr");
  render(<Desktop host={host} translate={translate} overrides={props} />);
  return { call };
}

const tile = () =>
  document.querySelector<HTMLButtonElement>('.ko-shell-grid__app[data-app="framing"]');
const folder = () => screen.queryByRole("dialog");

async function open() {
  const button = tile();
  if (!button) throw new Error("no tile");
  button.focus();
  act(() => button.click());
  await screen.findByRole("heading", { name: /^Cadrage de/ });
  return button;
}

/** Each deliverable's name and line, as the folder reads. */
const lines = () =>
  within(folder() as HTMLElement)
    .getAllByRole("listitem")
    .map((item) => [...item.querySelectorAll("button > span")].slice(1).map((s) => s.textContent));

describe("the Framing folder (KO-402)", () => {
  it("shows the eight deliverables of a new project, all to start, Functional suggested", async () => {
    const { call } = desktop(async () => overview());
    await open();
    expect(call).toHaveBeenCalledWith("framing.overview", { projectId: "p1" });
    expect(screen.getByRole("dialog", { name: "Cadrage de v0.1.0" })).toBeTruthy();
    expect(lines()).toEqual([
      ["Fonctionnel", "Suggéré par Koklo"],
      ["Données", "À commencer"],
      ["Architecture", "À commencer"],
      ["Technique", "À commencer"],
      ["Sécurité", "À commencer"],
      ["Design", "À commencer"],
      ["Qualité", "À commencer"],
      ["Versions", "v0.1.0 en cadrage"],
    ]);
    expect(
      screen.getByText(
        "Dans l’ordre qui vous va · seul le Fonctionnel figé est exigé pour faire valider v0.1.0",
      ),
    ).toBeTruthy();
  });

  it("says Figé and Pas dans v0.1.0, and the version is to submit", async () => {
    desktop(async () => overview({ functional: "frozen", architecture: "dismissed" }));
    await open();
    expect(lines()[0]).toEqual(["Fonctionnel", "Figé"]);
    expect(lines()[2]).toEqual(["Architecture", "Pas dans v0.1.0"]);
    expect(lines()[7]).toEqual(["Versions", "À soumettre"]);
  });

  it("says En cours for a deliverable that is started", async () => {
    desktop(async () => overview({}, ["data"]));
    await open();
    expect(lines()[1]).toEqual(["Données", "En cours"]);
  });

  describe("while Koklo's proposals wait (KO-504)", () => {
    /** The Review app on the desktop, as an instance with the `review` module has it. */
    const review = defineModule({
      id: "review",
      name: "Review",
      color: "#2563eb",
      spaces: ["product"],
      permissions: ["review.read"],
      operations: [],
      apps: [
        defineApp({
          id: "review",
          title: "framing.app.title",
          icon: "rate_review",
          color: "#2563eb",
          permission: "review.read",
          routes: [{ path: "/", load: async () => ({ default: () => null }) }],
          sidebar: [],
        }),
      ],
    });

    it("suggests the Review under the Functional spec, in Koklo's colour", async () => {
      desktop(async () => overview({}, ["functional"], 20), { modules: [framing, review] });
      await open();
      expect(lines()[0]).toEqual(["Fonctionnel", "Relecture suggérée"]);
    });

    it("says En cours again once every proposal is reviewed", async () => {
      desktop(async () => overview({}, ["functional"], 0), { modules: [framing, review] });
      await open();
      expect(lines()[0]).toEqual(["Fonctionnel", "En cours"]);
    });

    it("suggests nothing where the instance has no Review app", async () => {
      desktop(async () => overview({}, ["functional"], 20));
      await open();
      expect(lines()[0]).toEqual(["Fonctionnel", "En cours"]);
    });
  });

  it("opens the Design module's window from the Design tile where the instance has it (KO-701)", async () => {
    const design = defineModule({
      id: "design",
      name: "Design",
      color: "#e11d48",
      spaces: ["product"],
      permissions: ["design.read"],
      operations: [],
      apps: [
        defineApp({
          id: "design",
          title: "framing.app.title",
          icon: "palette",
          color: "#e11d48",
          permission: "design.read",
          routes: [{ path: "/", load: async () => ({ default: () => <p>Design module</p> }) }],
          sidebar: [],
        }),
      ],
    });
    desktop(async () => overview(), { modules: [framing, design] });
    await open();
    act(() =>
      within(folder() as HTMLElement)
        .getByRole("button", { name: /^Design/ })
        .click(),
    );
    expect(await screen.findByText("Design module")).toBeTruthy();
  });

  it("opens the Data module's window from the Data tile where the instance has it (KO-1304)", async () => {
    const data = defineModule({
      id: "data",
      name: "Data",
      color: "#c2410c",
      spaces: ["product"],
      permissions: ["data.read"],
      operations: [],
      apps: [
        defineApp({
          id: "data",
          title: "framing.app.title",
          icon: "database",
          color: "#c2410c",
          permission: "data.read",
          routes: [{ path: "/", load: async () => ({ default: () => <p>Data module</p> }) }],
          sidebar: [],
        }),
      ],
    });
    desktop(async () => overview(), { modules: [framing, data] });
    await open();
    act(() =>
      within(folder() as HTMLElement)
        .getByRole("button", { name: /^Données/ })
        .click(),
    );
    expect(await screen.findByText("Data module")).toBeTruthy();
  });

  it("closes on Escape and gives the focus back to the tile", async () => {
    desktop(async () => overview());
    const button = await open();
    expect(folder()?.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(folder()).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("closes on a click outside", async () => {
    desktop(async () => overview());
    await open();
    fireEvent.click(document.querySelector(".ko-shell-folder-view__veil") as Element);
    expect(folder()).toBeNull();
  });

  it("closes on a press on a control above the veil, which keeps the focus", async () => {
    desktop(async () => overview());
    const button = await open();
    fireEvent.pointerDown(screen.getByRole("heading", { name: /^Cadrage de/ }));
    expect(folder()).not.toBeNull();
    const dock = screen.getByRole("navigation", { name: "Dock" });
    const other = within(dock).getAllByRole("button")[0] as HTMLButtonElement;
    fireEvent.pointerDown(other);
    act(() => other.focus());
    expect(folder()).toBeNull();
    expect(document.activeElement).toBe(other);
    expect(document.activeElement).not.toBe(button);
  });

  it("opens a deliverable's window, which gives the focus back to the tile when closed", async () => {
    desktop(async () => overview());
    const button = await open();
    act(() =>
      within(folder() as HTMLElement)
        .getByRole("button", { name: /^Données/ })
        .click(),
    );
    expect(folder()).toBeNull();
    expect(await screen.findByRole("heading", { name: "Données" })).toBeTruthy();
    expect(screen.getAllByText("Ce que le site enregistre").length).toBeGreaterThan(0);
    act(() => screen.getByRole("button", { name: "Fermer" }).click());
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("says it is loading, then that it failed, and reads again on demand", async () => {
    let fail = true;
    desktop(async () => {
      if (fail) throw new Error("down");
      return overview();
    });
    act(() => tile()?.click());
    expect(within(folder() as HTMLElement).getByRole("status").textContent).toBe(
      "Chargement du cadrage…",
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    fail = false;
    act(() => screen.getByRole("button", { name: "Réessayer" }).click());
    expect(await screen.findByRole("heading", { name: "Cadrage de v0.1.0" })).toBeTruthy();
  });

  it("has no tile without framing.read", () => {
    desktop(async () => overview(), { can: (permission) => permission !== "framing.read" });
    expect(tile()).toBeNull();
  });

  it("opens as a folder, never as a window from the address", () => {
    desktop(async () => overview(), { windows: { w: "framing", f: "framing" } });
    expect(folder()).toBeNull();
    expect(document.querySelector(".ko-shell-window")).toBeNull();
  });
});
