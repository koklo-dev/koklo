// @vitest-environment jsdom
import { runOperation } from "@koklo/kit";
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { technical } from "../koklo.module.ts";
import {
  SALON_CHOICES,
  SALON_ENVIRONMENTS,
  SALON_OPEN_SMS,
  SALON_REQUIREMENT_GROUPS,
  SALON_REQUIREMENTS,
  SALON_STACK_GROUPS,
} from "../src/demo/salon.ts";
import TechnicalScreen from "../src/ui/app/technical-screen.tsx";
import { world } from "./context.ts";

/**
 * KO-1308, boards FinTechnique and FinTechniqueEnv: the Technical app in the engine's window, its operations run for
 * real on the in-memory spec. The shell's window reads its host and the desktop's actions from the shell's own files,
 * which the test stands in for.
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

/** The salon's technique being framed (the SMS still open), its operations answered by the module itself. */
function host(permissions: readonly string[] = ["technical.read", "technical.write"]) {
  const w = world(permissions);
  w.add("technical.group", {
    stack: SALON_STACK_GROUPS.map((group) => ({ ...group })),
    requirements: SALON_REQUIREMENT_GROUPS.map((group) => ({ ...group })),
  });
  for (const choice of SALON_CHOICES) {
    w.add(
      "technical.choice",
      choice.id === "sms"
        ? { ...SALON_OPEN_SMS, options: [...SALON_OPEN_SMS.options] }
        : { ...choice },
    );
  }
  for (const requirement of SALON_REQUIREMENTS) w.add("technical.requirement", { ...requirement });
  for (const environment of SALON_ENVIRONMENTS) {
    w.add("technical.environment", { ...environment, secrets: [...environment.secrets] });
  }
  current = {
    projectId: w.ctx.projectId ?? undefined,
    call: async <Output,>(id: string, input: unknown) => {
      const operation = technical.operations.find((op) => op.id === id);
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

function Window({ start }: { start: string }) {
  const [path, setPath] = useState(start);
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <TechnicalScreen appKey="technical" path={path} params={{}} navigate={setPath} />
    </FormatProvider>
  );
}

function open(start: string, permissions?: readonly string[]) {
  host(permissions);
  const view = render(<Window start={start} />);
  return { view, user: userEvent.setup() };
}

describe("the Technical app (KO-1308)", () => {
  it("lists the stack's roles with their counts, the groups under Stack only (board FinTechnique)", async () => {
    const { view } = open("/stack");
    const sidebar = await screen.findByRole("list", { name: "Sections de Technique" });
    await within(sidebar).findByRole("list", { name: "Stack" });
    expect(
      within(sidebar)
        .getAllByRole("button")
        .map((entry) => entry.textContent),
    ).toEqual([
      "layersStack8",
      "Interface2",
      "Serveur2",
      "Données1",
      "Services externes3",
      "ruleExigences6",
      "dnsEnvironnements",
      "descriptionRésumé pour le client",
    ]);
    expect(screen.getByText("Un choix par rôle, avec la raison.")).toBeTruthy();
    const table = await screen.findByRole("table", { name: "Groupes de Stack" });
    expect(within(table).getAllByRole("row")).toHaveLength(5);
    expect(within(table).getByText("Ce que le site utilise ailleurs")).toBeTruthy();
    expect(screen.getByText("1–4 sur 4")).toBeTruthy();
    const results = await axe.run(view.container, { rules: { region: { enabled: false } } });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });

  it("shows a role's choice and why, an open one `À trancher` with its options", async () => {
    const { user } = open("/stack/externes");
    const rows = await screen.findAllByRole("row");
    expect(rows.map((row) => row.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("PaiementStripeAucune carte chez nous"),
        expect.stringContaining("SMSÀ trancherLe prix et la délivrabilité en France décideront"),
      ]),
    );
    await user.click(screen.getByText("SMS"));
    await screen.findByRole("heading", { name: /SMS/ });
    expect(screen.getByText("Options envisagées")).toBeTruthy();
    expect(screen.getByText("Brevo, Twilio")).toBeTruthy();
  });

  it("lists the environments flat with their address and deployment, secrets named on the sheet (board FinTechniqueEnv)", async () => {
    const { user } = open("/environments");
    expect(
      await screen.findByText("Où tourne le site. Les secrets sont nommés, jamais montrés."),
    ).toBeTruthy();
    expect(await screen.findByText("recette.salon-lumiere.fr")).toBeTruthy();
    expect(screen.getByText("Au tag vX.Y.Z, après la recette signée")).toBeTruthy();
    expect(screen.getByText("1–3 sur 3")).toBeTruthy();
    await user.click(screen.getByText("Recette"));
    await screen.findByRole("heading", { name: /Recette/ });
    expect(screen.getByText("STRIPE_KEY, BREVO_KEY, DATABASE_URL")).toBeTruthy();
    expect(screen.getByText("Jeu « Salon de démo »")).toBeTruthy();
  });

  it("lists the requirements by category with their target", async () => {
    open("/requirements/disponibilite");
    expect(await screen.findByText("Le site est en ligne")).toBeTruthy();
    expect(screen.getByText("99,5 % par mois")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Mesure" })).toBeTruthy();
  });
});
