import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { submitInputs } from "./support/feature-form.tsx";
import { fake, serveProposals } from "./support/proposals.tsx";
import {
  commitOnSubmit,
  renderTechnical,
  serveTechnical,
  stackChoice,
} from "./support/technical.tsx";
import { polyfillRadix, procedures, resetWebMocks, watchUrl } from "./support/web-mocks.ts";
import { DESKTOP, setViewport } from "./viewport.ts";

vi.mock("next/navigation", async () => {
  const m = await import("./support/web-mocks.ts");
  return {
    useRouter: () => m.router,
    usePathname: () => m.pathname.current,
    useSearchParams: m.useSearchParams,
  };
});
vi.mock("../src/lib/auth-client.ts", async () => ({
  authClient: (await import("./support/web-mocks.ts")).authClient,
}));
vi.mock("../src/lib/orpc.ts", async () => ({
  orpc: (await import("./support/web-mocks.ts")).orpc,
}));

/**
 * TK-115f : les choix enregistrés « à trancher » se relisent comme les propositions de l'agent, sans le relancer :
 * option recommandée cochée, accepter ou garder à trancher, un seul enregistrement.
 */
const open = (id: string, role: string, over: Record<string, unknown> = {}) =>
  stackChoice(id, {
    role,
    layer: "external",
    status: "open",
    choice: undefined,
    recommended: "Brevo",
    options: ["Brevo", "Twilio"],
    criteria: [{ label: "Données en UE", values: ["Oui", "Non"] }],
    why: `Pourquoi ${role}.`,
    ...over,
  });
const CHOICES = [
  stackChoice("ST-api"),
  open("ST-sms", "Fournisseur SMS"),
  open("ST-mail", "Fournisseur e-mail"),
  open("ST-paie", "Paiement", { recommended: undefined }),
];

const entry = () => screen.findByRole("button", { name: "Relire 3 choix à trancher" });
const banner = () => screen.findByRole("group", { name: "Mode relecture" });
const group = () => screen.findByRole("radiogroup", { name: "Option retenue" });
const radio = async (name: string | RegExp) => within(await group()).getByRole("radio", { name });
const accept = () => screen.getByRole("button", { name: /^Accepter(?! les)/ });
const row = (name: RegExp) => screen.findByRole("button", { name });
const save = (count: number) =>
  screen.findByRole("button", { name: `Enregistrer ${count} dans la spec` });
const opened = async () => {
  renderTechnical({ search: "view=choices" });
  await row(/Fournisseur SMS : À trancher/);
};

beforeEach(() => {
  resetWebMocks();
  setViewport(DESKTOP);
  polyfillRadix();
  watchUrl();
  localStorage.clear();
  serveTechnical("owner", { choices: CHOICES });
});

describe("entrée de la relecture des choix (TK-115f)", () => {
  it("l'en-tête ouvre la relecture des choix à trancher, sans l'agent", async () => {
    renderTechnical();
    await userEvent.click(await entry());
    expect(await banner()).toHaveTextContent("3 choix à trancher · 0 accepté · 3 à relire");
    expect(window.location.search).toContain("view=choices");
    expect(procedures.aiProposeDeliverable).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Relire/ })).toBeNull();
  });

  it("des propositions de l'agent attendent : elles passent d'abord", async () => {
    serveProposals([fake(1)], { launchStatus: "running" });
    renderTechnical();
    expect(await screen.findByRole("button", { name: "Relire 1 proposition" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /choix à trancher$/ })).toBeNull();
  });

  it("designer : aucune entrée, même par l'adresse", async () => {
    resetWebMocks();
    serveTechnical("designer", { choices: CHOICES });
    renderTechnical({ search: "view=choices" });
    await screen.findByRole("button", { name: /Fournisseur SMS/ });
    expect(screen.queryByRole("group", { name: "Mode relecture" })).toBeNull();
    expect(screen.queryByRole("button", { name: /choix à trancher$/ })).toBeNull();
  });
});

describe("relecture des choix enregistrés (TK-115f)", () => {
  it("les seuls choix à trancher, leur comparaison et la recommandée cochée", async () => {
    await opened();
    expect(screen.queryByRole("button", { name: /^ST-api/ })).toBeNull();
    expect(await radio(/Brevo.*Recommandé/)).toBeChecked();
    expect(within(await group()).queryByRole("radio", { name: "À trancher plus tard" })).toBeNull();
    expect(screen.getByText("Pourquoi Fournisseur SMS.")).toBeVisible();
    const table = screen.getByRole("table", { name: "Options comparées" });
    expect(within(table).getByRole("row", { name: "Données en UE Oui Non" })).toBeVisible();
  });

  it("une autre option acceptée, un choix rejeté : seul l'accepté s'enregistre", async () => {
    commitOnSubmit(procedures.specBatchSubmit);
    await opened();
    await userEvent.click(await radio("Twilio"));
    await userEvent.click(accept());
    await row(/Fournisseur SMS : Twilio/);
    await userEvent.click(await row(/Fournisseur e-mail/));
    await userEvent.click(screen.getByRole("button", { name: /^Rejeter/ }));
    await userEvent.click(await save(1));
    await waitFor(() => expect(procedures.specBatchSubmit).toHaveBeenCalledTimes(1));
    expect(submitInputs()[0]?.operations).toEqual([
      { kind: "stack.update", specId: "ST-sms", status: "chosen", choice: "Twilio" },
    ]);
    await waitFor(() => expect(window.location.search).not.toContain("view=choices"));
  });

  it("« Accepter les restants » retient chaque recommandée ; sans recommandée, le choix reste à relire", async () => {
    await opened();
    await userEvent.click(screen.getByRole("button", { name: "Accepter les 2 recommandés" }));
    expect(await banner()).toHaveTextContent("2 acceptés · 1 à relire");
    expect(await save(2)).toBeVisible();
  });

  it("sans option cochée, « Accepter » ne retient rien et le dit", async () => {
    await opened();
    await userEvent.click(await row(/Paiement/));
    await userEvent.click(accept());
    expect(await screen.findByText("Cochez une option avant d'accepter ce choix.")).toBeVisible();
    expect(await banner()).toHaveTextContent("0 accepté · 3 à relire");
  });

  it("« Quitter la relecture » revient à la Stack sans rien écrire", async () => {
    await opened();
    await userEvent.click(screen.getByRole("button", { name: "Quitter la relecture" }));
    expect(await entry()).toBeVisible();
    expect(procedures.specBatchSubmit).not.toHaveBeenCalled();
  });
});
