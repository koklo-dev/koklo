// @vitest-environment jsdom
import { createTranslator, kitMessages } from "@koklo/kit";
import { type ModuleHost, Shell, type ShellProps } from "@koklo/shell";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { framing, framingMessages, framingOf } from "../koklo.module.ts";
import type { FramingOverview } from "../src/operations/overview.ts";

/** KO-407: "Not for this version" on a deliverable's window, and "To decide" on the desktop. */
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

interface State {
  stored: Record<string, string>;
  toFrame?: string[];
  number?: string;
  canManage?: boolean;
  client?: string | null;
}

function overview({
  stored,
  canManage = true,
  client = "Marie",
  toFrame = [],
  number = "0.1.0",
}: State): FramingOverview {
  const framed = framingOf({
    stored: Object.entries(stored).map(([deliverable, state]) => ({ deliverable, state })),
    started: new Set(),
    versionState: "framing",
  });
  return {
    version: { number, state: "framing", signed: false },
    toReview: 0,
    toFrame,
    ...framed,
    deliverables: framed.deliverables.map((line) =>
      line.state === "dismissed"
        ? {
            ...line,
            changed: {
              by: "Awa Diallo",
              at: "2027-02-04T10:00:00Z",
              reason: "le site reste simple.",
            },
          }
        : line,
    ),
    canManage,
    client,
    functional: null,
  };
}

function Desktop({
  host,
  initial,
}: {
  host: ModuleHost;
  initial: ShellProps["windows"] | undefined;
}) {
  const [windows, setWindows] = useState<ShellProps["windows"]>(initial ?? {});
  return (
    <Shell
      locale="fr"
      timeZone="Africa/Lome"
      modules={[framing]}
      translate={createTranslator([kitMessages, framingMessages]).forLocale("fr")}
      host={host}
      personId="awa"
      storage={null}
      windows={windows}
      onWindowsChange={setWindows}
    />
  );
}

/** A desktop over a framing whose stored states the operations change, as the API does. */
function desktop(state: State, windows?: ShellProps["windows"], version?: string) {
  const listeners = new Set<() => void>();
  const call = vi.fn(async (id: string, input: { deliverable?: string; version?: string }) => {
    if (id === "framing.dismiss") state.stored[input.deliverable as string] = "dismissed";
    if (id === "framing.restore") delete state.stored[input.deliverable as string];
    // Without a version, the current one's overview: another version followed is read on its own (KO-1280).
    if (id === "framing.overview" && version && !input.version)
      return overview({ ...state, number: "0.1.0" });
    return overview(state);
  });
  const host = {
    projectId: "p1",
    ...(version ? { version } : {}),
    call,
    can: () => true,
    proposalErrorText: () => undefined,
    changed: () => {
      for (const listener of listeners) listener();
    },
    onChanged: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as ModuleHost;
  render(<Desktop host={host} initial={windows} />);
  return { call, host };
}

const architecture = { w: "framing.architecture", f: "framing.architecture" };

describe("a deliverable set aside (board FinCadrageEcarte)", () => {
  it("asks why, says who set it aside and what it would have described, then brings it back", async () => {
    const { call } = desktop({ stored: {} }, architecture);
    fireEvent.click(await screen.findByRole("button", { name: "Pas pour cette version" }));
    fireEvent.change(screen.getByLabelText("Pourquoi, en quelques mots"), {
      target: { value: "le site reste simple." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Écarter" }));
    await screen.findByRole("heading", { name: "Pas dans v0.1.0" });
    expect(call).toHaveBeenCalledWith("framing.dismiss", {
      projectId: "p1",
      deliverable: "architecture",
      reason: "le site reste simple.",
    });
    expect(
      screen.getByText(
        "Écartée le 4 févr. par Awa : le site reste simple. Koklo ne la propose pas pour cette version, et elle ne part pas chez Marie.",
      ),
    ).toBeTruthy();
    // The line under the app's name, in the left bar, says so too.
    expect(screen.getAllByText("Pas dans v0.1.0")).toHaveLength(2);
    expect(
      screen.getByText("Elle aurait décrit : les composants, leurs échanges et l’hébergement."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Rétablir" }));
    await screen.findByRole("button", { name: "Pas pour cette version" });
    expect(screen.queryByText("Pas dans v0.1.0")).toBeNull();
  });

  it("offers no change to who may not manage the framing", async () => {
    desktop({ stored: { architecture: "dismissed" }, canManage: false }, architecture);
    await screen.findByRole("heading", { name: "Pas dans v0.1.0" });
    expect(screen.queryByRole("button", { name: "Rétablir" })).toBeNull();
  });
});

describe('"To decide" on the desktop (board FinCadrageBureau)', () => {
  it("says there is nothing while the Functional spec is open, then offers to submit", async () => {
    const state: State = { stored: {} };
    const { host } = desktop(state);
    await screen.findByText("Rien à décider pour l’instant.");
    state.stored.functional = "frozen";
    act(() => host.changed?.());
    const item = await screen.findByRole("button", { name: /Soumettre v0.1.0 à Marie/ });
    expect(item.textContent).toContain("Versions › v0.1.0 · 1 livrable figé");
    fireEvent.click(item);
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "Versions", exact: true } as never)).toBeTruthy(),
    );
  });

  it("offers to frame the features planned for the version the desktop follows (KO-603, board FinParBureauV2)", async () => {
    const { call } = desktop(
      { stored: {}, toFrame: ["F-029", "F-020"], number: "0.2.0" },
      undefined,
      "0.2.0",
    );
    const item = await screen.findByRole("button", { name: /Cadrer les 2 éléments de v0.2.0/ });
    expect(call).toHaveBeenCalledWith("framing.overview", { projectId: "p1", version: "0.2.0" });
    expect(item.textContent).toContain("Cadrage › Fonctionnel · F-029, F-020");
    expect(screen.queryByText("Rien à décider pour l’instant.")).toBeNull();
  });

  it("reads the current version's overview once when the desktop follows it, as the Framing tile does (KO-1280)", async () => {
    const { call } = desktop({ stored: {}, toFrame: ["F-029"] }, undefined, "0.1.0");
    await screen.findByRole("button", { name: /Cadrer/ });
    expect(call.mock.calls.filter(([id]) => id === "framing.overview")).toEqual([
      ["framing.overview", { projectId: "p1" }],
    ]);
  });

  it("speaks of the client when the project names none", async () => {
    desktop({ stored: { functional: "frozen" }, client: null });
    await screen.findByRole("button", { name: /Soumettre v0.1.0 à votre client/ });
  });
});
