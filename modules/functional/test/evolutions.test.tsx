// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { matchPath } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import FunctionalScreen from "../src/ui/app/functional-screen.tsx";
import { type SpecVersion, world } from "./world.ts";

/** KO-604: planning a change of a feature for a later version, the feature staying as its version holds it. */

let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => ({ openApp: vi.fn(), openPanel: vi.fn(), hasApp: () => false }),
}));

afterEach(() => cleanup());

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

let shown = "/";
function Window({ at }: { at: string }) {
  const [path, setPath] = useState(at);
  const params = matchPath("/group/$group", path) ?? matchPath("/feature/$feature", path) ?? {};
  shown = path;
  return (
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <FunctionalScreen appKey="functional" path={path} params={params} navigate={setPath} />
    </FormatProvider>
  );
}

const C2 = "Ça marche aussi sur téléphone.";
const NEW_C2 = "Le SMS commence par le prénom de la cliente.";

/** F-001 "Recevoir un rappel par SMS" in v0.1.0, then v0.1.0 signed (the fixture signs it: KO-605 builds signing). */
async function signedSms(more: SpecVersion[] = []) {
  const versions: SpecVersion[] = [
    { number: "0.1.0", current: true, signed: false },
    { number: "0.2.0", current: false, signed: false },
    ...more,
  ];
  const w = world({ versions });
  await w.run("createGroup", { title: "Rappels" });
  await w.run("createFeature", {
    group: "rappels",
    title: "Recevoir un rappel par SMS",
    summary: "La veille à 18 h, avec l’heure et l’adresse.",
    criteria: ["La veille à 18 h, avec l’heure et l’adresse.", C2, "Un message clair."],
    plannedFor: "0.1.0",
  });
  (versions[0] as SpecVersion).signed = true;
  (versions[0] as SpecVersion).current = false;
  (versions[1] as SpecVersion).current = true;
  return w;
}

const criteria = (texts: string[]) => texts.map((text, index) => ({ id: `C${index + 1}`, text }));

describe("planning a change for a later version (operations)", () => {
  it("keeps the signed version's content and gives v0.2.0 the new one", async () => {
    const w = await signedSms();
    const out = await w.run("updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      criteria: criteria([
        "La veille à 18 h, avec l’heure et l’adresse.",
        NEW_C2,
        "Un message clair.",
      ]),
    });
    expect(out).toMatchObject({ changed: true, forVersion: "0.2.0", feature: { version: 1 } });
    const base = await w.run("get", { feature: "F-001" });
    expect(base.feature.criteria[1].text).toBe(C2);
    expect(base.feature.version).toBe(1);
    expect(base.changes).toEqual([{ version: "0.2.0", line: NEW_C2, revision: 1 }]);
    const later = await w.run("get", { feature: "F-001", at: "0.2.0" });
    expect(later).toMatchObject({ at: "0.2.0", state: "written", feature: { version: 1 } });
    expect(later.feature.criteria[1].text).toBe(NEW_C2);
  });

  it("refuses a direct write of a feature of a signed version", async () => {
    const w = await signedSms();
    await expect(
      w.run("updateFeature", { feature: "F-001", baseVersion: 1, title: "Autre" }),
    ).rejects.toMatchObject({ messageKey: "functional.error.signed" });
  });

  it("refuses a second edit of the same change made without seeing the first", async () => {
    const w = await signedSms();
    await w.run("updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      title: "A",
    });
    await expect(
      w.run("updateFeature", { feature: "F-001", baseVersion: 0, forVersion: "0.2.0", title: "B" }),
    ).rejects.toMatchObject({ messageKey: "kit.error.editedMeanwhile" });
  });

  it("refuses a change for a version that is not above, and a move with it", async () => {
    const w = await signedSms();
    await expect(
      w.run("updateFeature", { feature: "F-001", baseVersion: 0, forVersion: "9.0.0", title: "A" }),
    ).rejects.toMatchObject({ messageKey: "kit.error.invalidEntity" });
    await expect(
      w.run("updateFeature", {
        feature: "F-001",
        baseVersion: 0,
        forVersion: "0.2.0",
        plannedFor: "0.2.0",
        title: "A",
      }),
    ).rejects.toMatchObject({ messageKey: "functional.error.evolutionPlan" });
  });

  it("lists, for v0.2.0, what is new in it and what it modifies, as it will be there", async () => {
    const w = await signedSms();
    await w.run("createGroup", { title: "Fidélité" });
    await w.run("createFeature", {
      group: "fidelite",
      title: "Gagner des points",
      plannedFor: "0.2.0",
    });
    await w.run("updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      title: "Recevoir un SMS à son prénom",
    });
    const v2 = await w.run("list", { version: "0.2.0" });
    expect(v2.features.map((f: { id: string; title: string }) => [f.id, f.title])).toEqual([
      ["F-001", "Recevoir un SMS à son prénom"],
      ["F-002", "Gagner des points"],
    ]);
    const all = await w.run("list", { version: "all" });
    expect(all.features[0]).toMatchObject({
      title: "Recevoir un rappel par SMS",
      evolvedIn: ["0.2.0"],
      state: "frozen",
    });
    const v1 = await w.run("list", { version: "0.1.0" });
    expect(v1.features.map((f: { title: string }) => f.title)).toEqual([
      "Recevoir un rappel par SMS",
    ]);
  });

  it("removes a planned change, v0.2.0 taking the feature back", async () => {
    const w = await signedSms();
    await w.run("updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      title: "A",
    });
    await w.run("removeEvolution", { feature: "F-001", forVersion: "0.2.0", baseVersion: 1 });
    const later = await w.run("get", { feature: "F-001", at: "0.2.0" });
    expect(later.feature).toMatchObject({ title: "Recevoir un rappel par SMS", version: 0 });
    expect(later.changes).toEqual([]);
  });
});

describe("the sheet (boards FinParFicheModif, FinParFicheV2)", () => {
  it("shows the lock, the planned change and the history of a feature of a signed version", async () => {
    const w = await signedSms();
    await w.run("updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      criteria: criteria([
        "La veille à 18 h, avec l’heure et l’adresse.",
        NEW_C2,
        "Un message clair.",
      ]),
    });
    current = w.host;
    const user = userEvent.setup();
    render(<Window at="/feature/F-001?for=all" />);
    await screen.findByRole("heading", { name: "Recevoir un rappel par SMS" });
    expect(screen.getByText("Figée pour v0.1.0")).toBeDefined();
    expect(
      screen.getByText("v0.1.0 est signée : une modification part dans une version suivante."),
    ).toBeDefined();
    expect(screen.getByText("Modification prévue")).toBeDefined();
    expect(screen.getByText(`· ${NEW_C2}`, { exact: false })).toBeDefined();
    expect(screen.getByText("Ajoutée en v0.1.0, modification prévue en v0.2.0")).toBeDefined();
    expect(screen.queryByRole("textbox")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Voir v0.2.0" }));
    await screen.findByText("Modification pour v0.2.0");
    expect(shown).toContain("at=0.2.0");
    expect(screen.getByDisplayValue(NEW_C2)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Voir v0.1.0" }));
    await screen.findByText("Figée pour v0.1.0");
  });

  it("plans a change from the button: edits in v0.2.0 write the change, v0.1.0 stays", async () => {
    const w = await signedSms();
    current = w.host;
    const user = userEvent.setup();
    render(<Window at="/feature/F-001" />);
    await screen.findByRole("heading", { name: "Recevoir un rappel par SMS" });
    await user.click(screen.getByRole("button", { name: "Prévoir une modification" }));
    await screen.findByText("Modification pour v0.2.0");
    expect(screen.getByText(/Rien n’est encore changé pour v0.2.0/)).toBeDefined();
    const title = screen.getByRole("textbox", { name: "Titre de la fonctionnalité" });
    await user.clear(title);
    await user.type(title, "Recevoir un SMS à son prénom");
    await waitFor(() =>
      expect([...w.evolutions.values()][0]?.data.title).toBe("Recevoir un SMS à son prénom"),
    );
    expect(w.store.get("functional.feature/F-001")?.data.title).toBe("Recevoir un rappel par SMS");
  });

  it("offers the versions above in a menu when there are several", async () => {
    const w = await signedSms([{ number: "0.3.0", current: false, signed: false }]);
    current = w.host;
    const user = userEvent.setup();
    render(<Window at="/feature/F-001" />);
    await screen.findByRole("heading", { name: "Recevoir un rappel par SMS" });
    await user.click(screen.getByRole("button", { name: "Prévoir une modification" }));
    const menu = await screen.findByRole("menu");
    await user.click(within(menu).getByRole("menuitem", { name: "Dans v0.3.0" }));
    await screen.findByText("Modification pour v0.3.0");
  });

  it("keeps the select of an unsigned version and says what it was added for", async () => {
    const w = world();
    await w.run("createGroup", { title: "Fidélité" });
    await w.run("createFeature", {
      group: "fidelite",
      title: "Gagner des points",
      plannedFor: "0.2.0",
    });
    current = w.host;
    render(<Window at="/feature/F-001?for=all" />);
    await screen.findByDisplayValue("Gagner des points");
    expect(screen.getByRole("combobox", { name: "Prévu pour" })).toBeDefined();
    expect(screen.getByText("Prévue pour v0.2.0 · à cadrer")).toBeDefined();
    expect(screen.getByText("Ajoutée pour v0.2.0")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Prévoir une modification" })).toBeNull();
  });
});

describe("the group's Version column (board FinParGroupe)", () => {
  it("says new for a later version and modified for a planned change", async () => {
    const w = await signedSms([{ number: "0.3.0", current: false, signed: false }]);
    await w.run("createFeature", {
      group: "rappels",
      title: "Payer en plusieurs fois",
      plannedFor: "0.3.0",
    });
    await w.run("updateFeature", {
      feature: "F-001",
      baseVersion: 0,
      forVersion: "0.2.0",
      title: "A",
    });
    current = w.host;
    render(<Window at="/group/rappels?for=all" />);
    await screen.findByText("v0.1.0 · modifiée en v0.2.0");
    expect(screen.getByText("v0.3.0 · nouvelle")).toBeDefined();
  });
});
