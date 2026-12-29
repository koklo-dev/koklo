// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { matchPath } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import attention from "../src/ui/client/attention.ts";
import ClientSpecScreen from "../src/ui/client/client-spec-screen.tsx";
import ClientSpecSidebar from "../src/ui/client/client-spec-sidebar.tsx";
import { forgetClientSpecs } from "../src/ui/client/use-client-spec.ts";

/** KO-608: "Ce qui change" in her "Votre projet" (boards FinMarieCeQuiChange, FinMarieCeQuiChangeBureau). */

let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => ({ openApp: vi.fn(), openPanel: vi.fn(), hasApp: () => false }),
}));

afterEach(() => {
  cleanup();
  forgetClientSpecs();
});

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const FP = "a".repeat(64);

const group = (id: string, title: string, state: string, titles: string[]) => ({
  id,
  title,
  description: `Ce que dit ${title}.`,
  state,
  validated:
    state === "validated"
      ? { at: "2027-02-09T10:00:00.000Z", by: "Marie Lefèvre", mine: true }
      : null,
  features: titles.map((item) => ({
    title: item,
    summary: `Résumé de ${item}`,
    criteria: ["Un."],
  })),
  changes: [] as unknown[],
  later: [] as unknown[],
});

const LOYALTY = {
  kind: "new",
  group: { id: "fidelite", title: "Fidélité" },
  feature: 1,
  title: "Une carte de fidélité",
  text: "Au bout de 10 rendez-vous, votre cliente a une prestation offerte.",
  instead: null,
  where: "new_group",
  requestedAt: null,
  state: "to_validate",
  fingerprint: FP,
};
const SMS = {
  kind: "modified",
  group: { id: "rappels", title: "Rappels" },
  feature: 1,
  title: "Le SMS de rappel dit le prénom",
  text: "Bonjour Inès, rendez-vous demain à 10 h 30…",
  instead: "Rappel : rendez-vous demain…",
  where: "requested",
  requestedAt: "2027-02-08T09:10:00.000Z",
  state: "to_validate",
  fingerprint: FP,
};
const DEPOSIT = {
  kind: "new",
  group: { id: "paiement", title: "Paiement de l’acompte" },
  feature: 2,
  title: "Vous choisissez le montant de l’acompte",
  text: "Entre 0 et 30 €, prestation par prestation.",
  instead: null,
  where: "group",
  requestedAt: null,
  state: "validated",
  fingerprint: FP,
};

/** v0.2.0 handed to her after v0.1.0, three changes, one validated (the board's state). */
function spec(overrides: Record<string, unknown> = {}) {
  return {
    version: "0.2.0",
    state: "with_client",
    submitted: { at: "2027-03-10T09:00:00.000Z", by: "Awa Diallo" },
    canValidate: true,
    canRequest: true,
    canSign: false,
    signature: null,
    next: null,
    agency: { name: "Atelier Lumière", elide: "yes" },
    groups: [
      group("prestations", "Prestations", "validated", ["Voir les prestations"]),
      group("paiement", "Paiement de l’acompte", "validated", [
        "Payer un acompte",
        "Vous choisissez le montant de l’acompte",
      ]),
      group("rappels", "Rappels", "to_validate", ["Le SMS de rappel dit le prénom"]),
      group("fidelite", "Fidélité", "to_validate", ["Une carte de fidélité"]),
    ],
    whatChanges: { live: true, total: 3, validated: 1, changes: [LOYALTY, SMS, DEPOSIT] },
    ...overrides,
  };
}

function hostOf(read: () => unknown, calls: [string, unknown][] = []): ModuleHost {
  return {
    projectId: "p",
    call: (async (operation: string, input: unknown) => {
      calls.push([operation, input]);
      if (operation === "functional.clientSpec") return read();
      if (operation === "functional.validateChange") {
        const value = read() as { failValidate?: Error };
        if (value.failValidate) throw value.failValidate;
      }
      return {};
    }) as ModuleHost["call"],
    can: () => true,
    errorOf: () => undefined,
    proposalErrorText: () => undefined,
  } as unknown as ModuleHost;
}

const ROUTES = ["/functional/$group/$feature", "/functional/$group", "/functional"];

function Window({ at }: { at: string }) {
  const [path, setPath] = useState(at);
  const params = ROUTES.reduce<Record<string, string> | undefined>(
    (found, route) => found ?? matchPath(route, path),
    undefined,
  );
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <nav aria-label="Barre">
        <ClientSpecSidebar path={path} navigate={setPath} />
      </nav>
      <main>
        <ClientSpecScreen appKey="idea" path={path} params={params ?? {}} navigate={setPath} />
      </main>
    </FormatProvider>
  );
}

function open(
  read: () => unknown,
  at = "/functional?view=changes",
  calls: [string, unknown][] = [],
) {
  current = hostOf(read, calls);
  render(<Window at={at} />);
  return userEvent.setup();
}

describe("Ce qui change (board FinMarieCeQuiChange)", () => {
  it("says how many changes wait, that her site does not move, and lists one card per change", async () => {
    open(() => spec());
    await screen.findByRole("heading", { level: 1, name: "Ce qui change" });
    expect(
      screen.getByText(
        "3 changements dans la prochaine version. 1 validé, 2 attendent votre avis.",
      ),
    ).toBeDefined();
    expect(
      screen.getByText(
        "Votre site en ligne ne bouge pas. Ces changements arrivent seulement quand vous les aurez validés, puis essayés.",
      ),
    ).toBeDefined();
    const list = screen.getByRole("list", { name: "Les changements de la prochaine version" });
    const cards = within(list).getAllByRole("listitem");
    expect(cards.map((card) => card.textContent)).toEqual([
      "NouveauÀ validerUne carte de fidélitéAu bout de 10 rendez-vous, votre cliente a une prestation offerte.Un nouveau groupeVoir dans Fidélitéchevron_right",
      "ModifiéÀ validerLe SMS de rappel dit le prénom« Bonjour Inès, rendez-vous demain à 10 h 30… » au lieu de « Rappel : rendez-vous demain… ».Votre demande du 8 févr. · dans RappelsVoir dans Rappelschevron_right",
      "NouveauValidéVous choisissez le montant de l’acompteEntre 0 et 30 €, prestation par prestation.Dans Paiement de l’acompteVoir dans Paiementchevron_right",
    ]);
    // The sidebar's entry above the groups, with how many wait; the groups stay as they stand.
    const entry = screen.getByRole("list", { name: "Ce qui change" });
    expect(
      within(entry)
        .getByRole("button", { name: /Ce qui change.*2/ })
        .getAttribute("aria-current"),
    ).toBe("page");
    const groups = screen.getByRole("list", { name: "Ce que fera votre site" });
    expect(within(groups).getByRole("button", { name: /Prestations.*validé/ })).toBeDefined();
    // Never a feature number.
    expect(document.body.textContent).not.toMatch(/F-\d{3}/);
    expect((await axe.run(document.body)).violations).toEqual([]);
  });

  it("says the version she signed does not move while the site is not live yet, and when nothing changes", async () => {
    open(() => spec({ whatChanges: { live: false, total: 0, validated: 0, changes: [] } }));
    await screen.findByText("Rien ne change pour l’instant dans la prochaine version.");
    expect(screen.getByText(/^La version que vous avez signée ne bouge pas\./)).toBeDefined();
    expect(
      screen.queryByRole("list", { name: "Les changements de la prochaine version" }),
    ).toBeNull();
  });

  it("opens a change in its group and validates it there with its fingerprint", async () => {
    const calls: [string, unknown][] = [];
    const user = open(() => spec(), "/functional?view=changes", calls);
    await user.click(
      await screen.findByRole("button", {
        name: "Voir dans Rappels, Le SMS de rappel dit le prénom",
      }),
    );
    await screen.findByRole("heading", { level: 1, name: "Le SMS de rappel dit le prénom" });
    expect(screen.getByText("Modifié")).toBeDefined();
    expect(screen.getByText("Ce changement attend votre avis.")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Valider ce changement" }));
    await waitFor(() =>
      expect(calls).toContainEqual([
        "functional.validateChange",
        { projectId: "p", group: "rappels", feature: 1, fingerprint: FP },
      ]),
    );
    await screen.findByText("Changement validé.");
  });

  it("says why the validation failed", async () => {
    const user = open(() => spec({ failValidate: new Error("down") }), "/functional/rappels/1");
    await user.click(await screen.findByRole("button", { name: "Valider ce changement" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Le changement n’a pas pu être validé. Réessayez.",
    );
  });

  it("shows a validated change without the button, and none to a Viewer", async () => {
    open(() => spec({ canValidate: false }), "/functional/fidelite/1");
    await screen.findByRole("heading", { level: 1, name: "Une carte de fidélité" });
    expect(screen.queryByRole("button", { name: "Valider ce changement" })).toBeNull();
    cleanup();
    forgetClientSpecs();
    open(() => spec(), "/functional/paiement/2");
    await screen.findByText("Ce changement est validé.");
    expect(screen.queryByRole("button", { name: "Valider ce changement" })).toBeNull();
  });

  it("shows the signing banner once every change is validated", async () => {
    const done = { ...spec().whatChanges, validated: 3 };
    done.changes = done.changes.map((card) => ({ ...card, state: "validated" }));
    open(() =>
      spec({
        canSign: true,
        whatChanges: done,
        groups: spec().groups.map((item) => ({ ...item, state: "validated" })),
      }),
    );
    await screen.findByText(
      "3 changements dans la prochaine version. 3 validés, rien n’attend votre avis.",
    );
    expect(screen.getByRole("button", { name: "Signer la version" })).toBeDefined();
  });

  it("falls back to the list of groups for a first version", async () => {
    open(() => spec({ whatChanges: null }));
    await screen.findByRole("heading", { level: 1, name: "Ce que fera votre site" });
    expect(screen.queryByRole("list", { name: "Ce qui change" })).toBeNull();
  });
});

describe("the desktop's card (board FinMarieCeQuiChangeBureau)", () => {
  it("says how many changes wait for her and opens Ce qui change", () => {
    expect(attention(spec(), "fr-FR")).toEqual([
      {
        id: "functional-changes",
        path: "/functional?view=changes",
        title: "Ce qui change dans la prochaine version",
        detail: "Votre projet › 2 changements attendent votre avis",
        icon: "difference",
        action: "Voir",
      },
    ]);
  });

  it("asks her to sign once every change is validated, and says nothing to a Viewer", () => {
    expect(attention(spec({ canSign: true }), "fr-FR")).toMatchObject([{ id: "functional-sign" }]);
    expect(attention(spec({ canValidate: false }), "fr-FR")).toEqual([]);
  });
});
