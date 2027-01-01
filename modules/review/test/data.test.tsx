// @vitest-environment jsdom
import type { ReviewGroups, ReviewProposal } from "@koklo/kit";
import type { ModuleHost } from "@koklo/shell";
import { matchPath } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reviewOf } from "../koklo.module.ts";
import ReviewScreen from "../src/ui/app/review-screen.tsx";

/**
 * KO-1306: Data in the Review, as the engine's generated operations answer (`data.reviewGroups`, `data.acceptGroup`,
 * `data.reviewProposal`): its card, its domains, `Accepter les 2` on Réservations, and a table's page showing its sheet
 * instead of criteria, with `Modifier dans Données` (the table is changed in the Data app).
 */

let current: ModuleHost;
const shell = { openApp: vi.fn(), openPanel: vi.fn() };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
});

let at_ = "/";

function Window({ at }: { at: string }) {
  const [path, setPath] = useState(at);
  const route = path.split("?")[0] ?? "/";
  const params =
    matchPath("/deliverable/$deliverable/proposal/$proposal", route) ??
    matchPath("/deliverable/$deliverable/group/$group", route) ??
    matchPath("/deliverable/$deliverable", route) ??
    {};
  at_ = path;
  return (
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <ReviewScreen appKey="review" path={path} params={params} navigate={setPath} />
    </FormatProvider>
  );
}

type State = "to_review" | "accepted" | "modified";

/** The salon's 6 tables in their 4 domains, as Koklo proposed them. */
const DOMAINS: [string, string, string[]][] = [
  ["reservations", "Réservations", ["creneaux", "rendez_vous"]],
  ["clientes", "Clientes", ["clientes"]],
  ["salon", "Salon", ["employees", "prestations"]],
  ["paiements", "Paiements", ["acomptes"]],
];

const TITLES: Record<string, string> = {
  creneaux: "Créneaux",
  rendez_vous: "Rendez-vous",
  clientes: "Clientes",
  employees: "Employées",
  prestations: "Prestations",
  acomptes: "Acomptes",
};

function data() {
  const items = DOMAINS.flatMap(([domain, , keys]) =>
    keys.map((key) => ({
      id: `tables.${key}`,
      group: `tables/${domain}`,
      title: TITLES[key] as string,
      summary: key === "rendez_vous" ? "Un rendez-vous pris par une cliente" : "",
      kind: "new" as const,
      state: "to_review" as State,
      plannedFor: "0.1.0" as string | null,
      version: 1,
    })),
  );
  const counts = (list: typeof items) => {
    const toReview = list.filter((item) => item.state === "to_review").length;
    return { toReview, reviewed: list.length - toReview, total: list.length };
  };
  const reviewGroups = (input: { group?: string }): ReviewGroups => ({
    version: "0.1.0",
    proposedAt: null,
    ...counts(items),
    accepted: items.filter((item) => item.state === "accepted").length,
    modified: 0,
    canAccept: true,
    groups: DOMAINS.map(([domain, title]) => ({
      id: `tables/${domain}`,
      title,
      description: `Ce que ${title} enregistre.`,
      ...counts(items.filter((item) => item.group === `tables/${domain}`)),
    })),
    items: items.filter((item) => item.group === input.group),
    itemTotal: items.filter((item) => item.group === input.group).length,
    page: 1,
  });
  const acceptGroup = (input: { group: string }) => {
    const waiting = items.filter(
      (item) => item.group === input.group && item.state === "to_review",
    );
    for (const item of waiting) item.state = "accepted";
    return { group: input.group, accepted: waiting.length };
  };
  const reviewProposal = (input: { proposal: string }): ReviewProposal => {
    const item = items.find((found) => found.id === input.proposal);
    if (!item) throw Object.assign(new Error("gone"), { key: "kit.error.notFound" });
    return {
      version: "0.1.0",
      canWrite: true,
      proposal: {
        id: item.id,
        title: item.title,
        summary: item.summary,
        sheet: {
          rows: [
            { label: "Domaine", value: "Réservations" },
            { label: "Rôle", value: "Un rendez-vous pris par une cliente" },
            { label: "Liée à", value: "clientes, creneaux" },
          ],
          table: {
            title: "Champs",
            columns: ["Champ", "Type", "Obligatoire", "Note"],
            rows: [
              ["id", "uuid", "Oui", "Clé"],
              ["cliente_id", "→ clientes", "Oui", ""],
              ["cree_le", "date et heure", "Oui", ""],
            ],
          },
        },
        open: { app: "data", path: "/tables/reservations/rendez_vous" },
        plannedFor: item.plannedFor,
        kind: "new",
        state: item.state,
        reason: "Le Fonctionnel dit : « La cliente choisit un créneau. »",
        baseVersion: item.version,
      },
      group: { id: item.group, title: "Réservations" },
      siblings: items
        .filter((other) => other.group === item.group)
        .map((other) => ({ id: other.id, state: other.state })),
      versions: [{ number: "0.1.0", current: true }],
    };
  };
  const acceptProposed = (input: { proposal: string }) => {
    const item = items.find((found) => found.id === input.proposal);
    if (!item) throw new Error("gone");
    item.state = "accepted";
    item.version += 1;
    return { id: item.id, title: item.title, plannedFor: "0.1.0", reviewed: "accepted" };
  };
  return { items, counts, reviewGroups, acceptGroup, reviewProposal, acceptProposed };
}

function open(at: string, spec = data()) {
  const listeners = new Set<() => void>();
  const call = vi.fn(async (operation: string, input: Record<string, unknown>) => {
    if (operation === "review.overview") {
      return {
        version: { number: "0.1.0", state: "framing" },
        ...reviewOf({
          dismissed: new Set(),
          counts: new Map([
            [
              "data",
              {
                ...spec.counts(spec.items),
                proposedAt: null,
                groups: "data.reviewGroups",
                acceptGroup: "data.acceptGroup",
                proposal: "data.reviewProposal",
                acceptProposal: "data.acceptProposed",
                dismissProposal: "data.dismissProposed",
              },
            ],
          ]),
        }),
      };
    }
    if (operation === "data.reviewGroups") return spec.reviewGroups(input);
    if (operation === "data.acceptGroup") return spec.acceptGroup(input as never);
    if (operation === "data.reviewProposal") return spec.reviewProposal(input as never);
    if (operation === "data.acceptProposed") return spec.acceptProposed(input as never);
    throw new Error(`not wired: ${operation}`);
  });
  current = {
    projectId: "p1",
    call,
    can: () => true,
    proposalErrorText: () => undefined,
    errorOf: (error: unknown) => {
      const key = (error as { key?: string }).key;
      return key ? { key, params: {} } : undefined;
    },
    changed: () => {
      for (const listener of listeners) listener();
    },
    onChanged: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  } as unknown as ModuleHost;
  const view = render(<Window at={at} />);
  return { call, view, user: userEvent.setup(), spec };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

const sidebarCount = () =>
  within(screen.getByRole("list", { name: "Livrables" }))
    .getByRole("button", { name: /^Données/ })
    .textContent?.replace(/^databaseDonnées/, "");

describe("Data in the Review (KO-1306)", () => {
  it("gives Data its card, then its domains with what each has to review", async () => {
    const { user } = open("/");
    const cards = within(await screen.findByRole("list", { name: "Relecture" }));
    const card = cards.getByRole("button", { name: /Données/ });
    expect(card.textContent).toContain("6 à relire");
    await user.click(card);
    expect(at_).toBe("/deliverable/data");
    const table = await screen.findByRole("table", { name: "Groupes à relire" });
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([
      "RéservationsCe que Réservations enregistre.0 sur 2À relirechevron_right",
      "ClientesCe que Clientes enregistre.0 sur 1À relirechevron_right",
      "SalonCe que Salon enregistre.0 sur 2À relirechevron_right",
      "PaiementsCe que Paiements enregistre.0 sur 1À relirechevron_right",
    ]);
  });

  it("accepts the domain Réservations: its 2 tables are reviewed and the count drops", async () => {
    const { user, call } = open("/deliverable/data/group/tables%2Freservations");
    const rows = await screen.findByRole("table", { name: "Propositions du groupe" });
    // The keys of the tables, without their section.
    expect(
      within(rows)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([
      "creneauxCréneauxNouvelleÀ relirechevron_right",
      "rendez_vousRendez-vous · Un rendez-vous pris par une clienteNouvelleÀ relirechevron_right",
    ]);
    expect(sidebarCount()).toBe("6");
    await user.click(screen.getByRole("button", { name: "Accepter les 2" }));
    expect(call).toHaveBeenCalledWith("data.acceptGroup", {
      projectId: "p1",
      group: "tables/reservations",
      version: "0.1.0",
    });
    expect(await screen.findByText("2 propositions acceptées.")).toBeDefined();
    expect(
      await screen.findByText("Ce que Réservations enregistre. · 2 relues sur 2"),
    ).toBeDefined();
    expect(sidebarCount()).toBe("4");
  });

  it("shows a table's sheet instead of criteria, and changes it in the Data app", async () => {
    const { user, view } = open("/deliverable/data/proposal/tables.rendez_vous");
    await screen.findByRole("heading", { level: 1, name: "Rendez-vous" });
    expect(screen.getAllByText("rendez_vous").length).toBeGreaterThan(0);
    expect(screen.queryByRole("region", { name: "Critères d’acceptation" })).toBeNull();
    const sheet = within(screen.getByLabelText("Fiche de rendez_vous"));
    expect(sheet.getByText("Domaine")).toBeDefined();
    expect(sheet.getByText("Un rendez-vous pris par une cliente")).toBeDefined();
    const fields = within(screen.getByRole("table", { name: "Champs" }));
    expect(
      fields
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual(["iduuidOuiClé", "cliente_id→ clientesOui", "cree_ledate et heureOui"]);
    const toolbar = within(screen.getByRole("toolbar", { name: "Décider de cette proposition" }));
    expect(toolbar.queryByRole("button", { name: "Modifier" })).toBeNull();
    await user.click(toolbar.getByRole("button", { name: "Modifier dans Données" }));
    expect(shell.openApp).toHaveBeenCalledWith("data", "/tables/reservations/rendez_vous");
    await a11y(view.container);
  });

  it("accepts a table and opens the next one to review", async () => {
    const { user } = open("/deliverable/data/proposal/tables.creneaux");
    await screen.findByRole("heading", { level: 1, name: "Créneaux" });
    await user.click(screen.getByRole("button", { name: "Accepter" }));
    await screen.findByRole("heading", { level: 1, name: "Rendez-vous" });
    expect(at_).toBe("/deliverable/data/proposal/tables.rendez_vous");
    expect(screen.getByText("creneaux acceptée.")).toBeDefined();
  });
});
