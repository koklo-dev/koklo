// @vitest-environment jsdom
import { runOperation } from "@koklo/kit";
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { architecture } from "../koklo.module.ts";
import { SALON_COMPONENTS, SALON_DECISIONS, SALON_FLOWS, SALON_LAYERS } from "../src/demo/salon.ts";
import ArchitectureScreen from "../src/ui/app/architecture-screen.tsx";
import { world } from "./context.ts";

/**
 * KO-1310, redone on boards DaArchi to DaArchiDecision: the Architecture app in the engine's window, its operations
 * run for real on the in-memory spec. The shell's window reads its host and the desktop's
 * actions from the shell's own files, which the test stands in for.
 */

let current: ModuleHost;
const openApp = vi.fn();
vi.mock("../node_modules/@koklo/shell/dist/module-host.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useModuleHost: () => current,
}));
vi.mock("../node_modules/@koklo/shell/dist/shell-context.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useShell: () => ({ openApp, openPanel: vi.fn(), hasApp: () => false }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

/** The salon's architecture being framed, its operations answered by the module itself. */
function host(permissions: readonly string[] = ["architecture.read", "architecture.write"]) {
  const w = world(permissions);
  w.add("architecture.group", { components: plain(SALON_LAYERS) });
  for (const component of SALON_COMPONENTS) w.add("architecture.component", plain(component));
  for (const decision of SALON_DECISIONS) w.add("architecture.adr", plain(decision));
  for (const flow of SALON_FLOWS) w.add("architecture.flow", plain(flow));
  current = {
    projectId: w.ctx.projectId ?? undefined,
    call: async <Output,>(id: string, input: unknown) => {
      const operation = architecture.operations.find((op) => op.id === id);
      if (!operation) throw Object.assign(new Error(`${id} is off`), { key: "kit.error.notFound" });
      return (await runOperation(operation, input as never, w.ctx)) as Output;
    },
    can: (permission) => permissions.includes(permission),
    errorOf: (error) => {
      const { key, params } = error as { key?: string; params?: Record<string, unknown> };
      return key ? { key, params: params ?? {} } : undefined;
    },
    proposalLabels: {} as ModuleHost["proposalLabels"],
    proposalErrorText: () => undefined,
  };
  return w;
}

function Window({ start, onPath }: { start: string; onPath?: (path: string) => void }) {
  const [path, setPath] = useState(start);
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <ArchitectureScreen
        appKey="architecture"
        path={path}
        params={{}}
        navigate={(next) => {
          onPath?.(next);
          setPath(next);
        }}
      />
    </FormatProvider>
  );
}

function open(start: string, permissions?: readonly string[]) {
  const w = host(permissions);
  const paths: string[] = [];
  const view = render(<Window start={start} onPath={(path) => paths.push(path)} />);
  return { view, user: userEvent.setup(), w, paths };
}

const axeOf = async (container: HTMLElement) =>
  (await axe.run(container, { rules: { region: { enabled: false } } })).violations.map(
    (violation) => violation.id,
  );

describe("the Architecture app (KO-1310)", () => {
  it("draws the four layers whole, each component a box, and opens a component's sheet beside the schema", async () => {
    const { view, user, paths } = open("/schema");
    const sidebar = await screen.findByRole("list", { name: "Sections de Architecture" });
    expect(
      within(sidebar)
        .getAllByRole("button")
        .map((entry) => entry.textContent),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Schéma"),
        expect.stringContaining("Composants"),
        expect.stringContaining("Décisions"),
        expect.stringContaining("Flux"),
        expect.stringContaining("Résumé pour le client"),
      ]),
    );
    const canvas = await screen.findByRole("region", { name: "Schéma de l’architecture" });
    for (const layer of [
      "Utilisateurs",
      "Applications",
      "Services",
      "Données et services externes",
    ]) {
      expect(within(canvas).getByText(layer)).toBeTruthy();
    }
    expect(screen.getByText("8 composants · 3 personnes · 12 échanges")).toBeTruthy();
    expect(within(canvas).getByRole("button", { name: "Cliente" })).toBeTruthy();
    expect(
      within(canvas).getByRole("button", { name: /^Stripe,\s?Service externe$/ }),
    ).toBeTruthy();
    expect(within(canvas).getByText("webhook")).toBeTruthy();
    expect(await axeOf(view.container)).toEqual([]);

    await user.click(within(canvas).getByRole("button", { name: /^API,\s?Service$/ }));
    expect(paths.at(-1)).toBe("/schema/-/api");
    const sheet = await screen.findByRole("region", { name: "Fiche du composant API" });
    expect(within(sheet).getByText("Tables qu’il gère")).toBeTruthy();
    expect(within(sheet).getByText("rendez_vous")).toBeTruthy();
    expect(within(sheet).getByText("Appelé par")).toBeTruthy();
    expect(await axeOf(view.container)).toEqual([]);
    await user.click(within(sheet).getByRole("radio", { name: "YAML" }));
    expect(await within(sheet).findByText(/api\.yaml$/)).toBeTruthy();
    expect(paths.at(-1)).toBe("/schema/-/api?view=yaml");
  });

  it("lists a layer's components with their technology, and a component's links on its sheet", async () => {
    const { view } = open("/components/services/api");
    await screen.findByRole("heading", { name: /API/ });
    expect(screen.getByText("Couche")).toBeTruthy();
    expect(screen.getByText("Services", { selector: "dd" })).toBeTruthy();
    expect(screen.getByText("→ taches")).toBeTruthy();
    expect(screen.getAllByText("Asynchrone").length).toBeGreaterThan(0);
    expect(screen.queryByRole("list", { name: "Vérifications" })).toBeNull();
    expect(await axeOf(view.container)).toEqual([]);
  });

  it("opens a decision on its own page: context, decision, gains and costs, options set aside, in plain words", async () => {
    const { view, user, paths } = open("/decisions");
    expect(
      await screen.findByText(
        "Pourquoi le site est découpé ainsi : une décision par choix tranché.",
      ),
    ).toBeTruthy();
    expect((await screen.findAllByRole("row")).map((row) => row.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("ADR-003Le paiement chez Stripe, aucune carte chez nousAcceptée"),
      ]),
    );
    await user.click(screen.getAllByText("ADR-003")[0] as HTMLElement);
    await screen.findByRole("heading", { name: "Le paiement chez Stripe, aucune carte chez nous" });
    expect(screen.getByText(/\/ADR-003\./)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Contexte" })).toBeTruthy();
    expect(screen.getByText("Aucune donnée de carte à protéger")).toBeTruthy();
    const options = screen.getByRole("table", { name: "Alternatives écartées" });
    expect(within(options).getByText("Paiement sur place")).toBeTruthy();
    expect(
      screen.getByText("Les cartes de vos clientes ne passent jamais par votre site."),
    ).toBeTruthy();
    const concerned = screen.getByRole("region", { name: "Composants concernés" });
    expect(
      within(concerned)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["API", "Stripe"]);
    expect(await axeOf(view.container)).toEqual([]);
    await user.click(screen.getByRole("radio", { name: "Fichier" }));
    expect(await screen.findByText("Source de vérité")).toBeTruthy();
    await user.click(within(screen.getByRole("radio", { name: "Décision" })).getByText("Décision"));
    await user.click(
      within(screen.getByRole("region", { name: "Composants concernés" })).getByRole("button", {
        name: "Stripe",
      }),
    );
    expect(paths.at(-1)).toBe("/schema/-/stripe");
  });

  it("draws a flow as a sequence, its cases framed, and opens its sheet and its file beside it", async () => {
    const { view, user } = open("/flows/-/reserver");
    const canvas = await screen.findByRole("region", {
      name: "Séquence du flux Réserver un créneau",
    });
    expect(screen.getByText("reserver · 6 participants · 13 messages")).toBeTruthy();
    expect(within(canvas).getByText("alt")).toBeTruthy();
    expect(within(canvas).getByText("Paiement réussi")).toBeTruthy();
    expect(within(canvas).getByText("Paiement refusé")).toBeTruthy();
    expect(within(canvas).getByText(/^7\s+Webhook : paiement réussi$/)).toBeTruthy();
    expect(await axeOf(view.container)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Fiche du flux" }));
    const sheet = await screen.findByRole("region", { name: "Fiche du flux Réserver un créneau" });
    expect(
      within(sheet).getByText(
        "Cliente, Site de réservation, API, PostgreSQL, Stripe, Tâches de fond",
      ),
    ).toBeTruthy();
    await user.click(within(sheet).getByRole("radio", { name: "YAML" }));
    expect(await within(sheet).findByText(/reserver\.yaml$/)).toBeTruthy();
  });

  it("flags a component in no layer on the schema and its sheet, and a step to a removed component on its flow", async () => {
    const w = host();
    w.add("architecture.component", { id: "surveillance", title: "Surveillance" });
    const sms = w.rows.find((row) => row.key === "brevo");
    if (sms) sms.deleted = true;
    const schema = render(<Window start="/schema" />);
    const checks = await screen.findByRole("list", { name: "Vérifications" });
    expect(
      within(checks)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "warningSans couche : surveillance. Rangez chaque composant dans une couche.",
      "warningtaches mène à brevo, qui n’est pas un composant.",
      "warningFlux rappel, étape 2 : brevo n’est pas un composant.",
      "warningFlux rappel, étape 3 : brevo n’est pas un composant.",
    ]);
    expect(screen.getByText("Sans couche")).toBeTruthy();
    schema.unmount();

    render(<Window start="/components/-/surveillance" />);
    const here = await screen.findByRole("list", { name: "Vérifications" });
    expect(here.textContent).toContain("Ce composant n’est dans aucune couche");
    cleanup();

    render(<Window start="/flows/-/rappel" />);
    const flow = await screen.findByRole("list", { name: "Vérifications" });
    expect(
      within(flow)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "warningÉtape 2 : brevo n’est pas un composant.",
      "warningÉtape 3 : brevo n’est pas un composant.",
    ]);
  });
});
