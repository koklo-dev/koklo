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
 * KO-1310: the Architecture app in the engine's window, its operations run for real on the in-memory spec (no board
 * yet, KO-1252: checked against the Data and Technical pages). The shell's window reads its host and the desktop's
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
  it("draws the schema as sober bands by layer, components as boxes, links with what passes", async () => {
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
    const schema = await screen.findByRole("list", { name: "Schéma des composants par couche" });
    expect(
      within(schema)
        .getAllByRole("heading")
        .map((heading) => heading.textContent),
    ).toEqual(["Utilisateurs", "Applications", "Services", "Données et externes"]);
    // The layer's name carries the violet accent in the text; the bands and boxes stay neutral.
    const layer = within(schema).getByRole("heading", { name: "Services" });
    expect(layer.style.color).toBe("var(--ko-koklo-text)");
    const box = within(schema).getByRole("button", { name: "Ouvrir API" });
    expect(box.textContent).toBe("APIHono + oRPC");
    expect(box.style.background).toBe("var(--ko-raised)");
    const links = screen.getByRole("table", { name: "Liens entre les composants" });
    expect(
      within(links)
        .getAllByRole("row")
        .map((row) => row.textContent),
    ).toEqual(
      expect.arrayContaining([
        "Tâches de fondchevron_rightEnvoi de SMSEnvoie le rappelAsynchrone",
        "APIchevron_rightBase de donnéesLit et écritSynchrone",
      ]),
    );
    expect(await axeOf(view.container)).toEqual([]);
    await user.click(box);
    expect(paths.at(-1)).toMatch(/^\/components\/services\/api/);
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

  it("lists the decisions with their number and status, and a decision's context, decision and consequences", async () => {
    const { user } = open("/decisions");
    expect(
      await screen.findByText(
        "Pourquoi le site est découpé ainsi : une décision par choix tranché.",
      ),
    ).toBeTruthy();
    expect((await screen.findAllByRole("row")).map((row) => row.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("ADR-004L’acompte est payé chez StripeAcceptée"),
      ]),
    );
    // The row opens from its first cell, the decision's number.
    await user.click(screen.getByText("ADR-004"));
    await screen.findByRole("heading", { name: /L’acompte est payé chez Stripe/ });
    expect(screen.getByText("Contexte")).toBeTruthy();
    expect(screen.getByText("Conséquences")).toBeTruthy();
    expect(
      screen.getByText("Le paiement passe par Stripe, qui confirme par un webhook."),
    ).toBeTruthy();
  });

  it("draws a flow as a sequence of steps, from → to, asynchronous ones said", async () => {
    const { view } = open("/flows/-/reserver");
    await screen.findByRole("heading", { name: /Réserver un créneau avec acompte/ });
    const sequence = await screen.findByRole("region", { name: "Séquence" });
    const steps = within(sequence).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      "1clienteschevron_rightreservationChoisit un créneau",
      "2reservationchevron_rightapiPOST /rendez-vous",
      "3apichevron_rightstripeCrée le paiement de l’acompte",
      "4stripechevron_rightapiConfirme le paiementAsynchrone",
      "5apichevron_rightbaseEnregistre le rendez-vous",
      "6apichevron_righttachesPlanifie le rappel de la veilleAsynchrone",
    ]);
    expect(await axeOf(view.container)).toEqual([]);
  });

  it("flags a component in no layer on the schema and its sheet, and a step to a removed component on its flow", async () => {
    const w = host();
    w.add("architecture.component", { id: "surveillance", title: "Surveillance" });
    const sms = w.rows.find((row) => row.key === "sms");
    if (sms) sms.deleted = true;
    const schema = render(<Window start="/schema" />);
    const checks = await screen.findByRole("list", { name: "Vérifications" });
    expect(
      within(checks)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "warningSans couche : surveillance. Rangez chaque composant dans une couche.",
      "warningtaches mène à sms, qui n’est pas un composant.",
      "warningFlux rappel, étape 2 : sms n’est pas un composant.",
      "warningFlux rappel, étape 3 : sms n’est pas un composant.",
    ]);
    expect(screen.getByRole("heading", { name: "Sans couche" })).toBeTruthy();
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
      "warningÉtape 2 : sms n’est pas un composant.",
      "warningÉtape 3 : sms n’est pas un composant.",
    ]);
  });
});
