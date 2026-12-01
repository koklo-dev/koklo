import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fake, serveProposals } from "./support/proposals.tsx";
import { renderTechnical, serveTechnical } from "./support/technical.tsx";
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

/** TK-115m : une proposition se corrige dans le formulaire de son type, puis s'accepte corrigée. */
beforeEach(() => {
  resetWebMocks();
  polyfillRadix();
  watchUrl();
  setViewport(DESKTOP);
});

const NFR = {
  category: "performance",
  title: "Réponse rapide",
  target: "p95 < 300 ms",
  statement: "Les lectures répondent vite.",
  verification: "ci_measure",
  verificationDetail: "k6",
  links: [],
};

const open = async () => {
  serveTechnical("owner");
  serveProposals([fake(1, { kind: "nfr", title: "Réponse rapide", content: NFR })]);
  renderTechnical({ search: "view=review" });
  await userEvent.click(await screen.findByRole("button", { name: "Modifier" }));
  return screen.findByRole("dialog", { name: "Modifier l'exigence" });
};
const accept = (panel: HTMLElement) =>
  within(panel).getByRole("button", { name: "Accepter la version modifiée" });

// biome-ignore lint/complexity/noExcessiveLinesPerFunction: suite de cas, un test par comportement
describe("corriger une proposition en relecture", () => {
  it("le formulaire du type, prérempli ; la version corrigée est acceptée", async () => {
    const panel = await open();
    const target = within(panel).getByRole("textbox", { name: /Cible/ });
    expect(target).toHaveValue("p95 < 300 ms");
    expect(accept(panel)).toBeDisabled();
    await userEvent.clear(target);
    await userEvent.type(target, "p95 < 200 ms");
    await userEvent.click(accept(panel));
    await waitFor(() => expect(procedures.proposalDecide).toHaveBeenCalledTimes(1));
    expect(procedures.proposalDecide.mock.calls[0]?.[0]).toMatchObject({
      decision: "accept",
      edited: { ...NFR, target: "p95 < 200 ms" },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(procedures.specBatchSubmit).not.toHaveBeenCalled();
  });

  it("un champ vidé est signalé et rien ne part", async () => {
    const panel = await open();
    await userEvent.clear(within(panel).getByRole("textbox", { name: /Cible/ }));
    await userEvent.click(accept(panel));
    expect(await within(panel).findByText(/1 point à corriger/)).toBeVisible();
    expect(procedures.proposalDecide).not.toHaveBeenCalled();
  });

  it("un choix part de l'option cochée à l'écran, recommandée d'avance", async () => {
    serveTechnical("owner");
    const content = {
      role: "E-mails",
      components: [],
      status: "open",
      recommended: "Brevo",
      options: ["Brevo", "Resend"],
      criteria: [{ label: "Prix", values: ["9 €", "20 €"] }],
      why: "Envois.",
      requirements: [],
      decisions: [],
    };
    serveProposals([fake(1, { kind: "stack", title: "E-mails", content })]);
    renderTechnical({ search: "view=review" });
    await userEvent.click(await screen.findByRole("radio", { name: "Resend" }));
    await userEvent.click(screen.getByRole("button", { name: "Modifier" }));
    const panel = await screen.findByRole("dialog", { name: "Modifier le choix technique" });
    expect(within(panel).getByRole("textbox", { name: /Choix retenu/ })).toHaveValue("Resend");
    await userEvent.type(within(panel).getByRole("textbox", { name: /Pourquoi/ }), " Fiables.");
    await userEvent.click(accept(panel));
    await waitFor(() => expect(procedures.proposalDecide).toHaveBeenCalledTimes(1));
    expect(procedures.proposalDecide.mock.calls[0]?.[0]).toMatchObject({
      edited: { status: "chosen", choice: "Resend", why: "Envois. Fiables." },
    });
  });

  it("les raccourcis de la relecture ne décident rien depuis le panneau ; fermer abandonne", async () => {
    const panel = await open();
    accept(panel).focus();
    within(panel).getByRole("button", { name: "Fermer la correction" }).focus();
    await userEvent.keyboard("a");
    await userEvent.keyboard("r");
    expect(procedures.proposalDecide).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(procedures.proposalDecide).not.toHaveBeenCalled();
  });
});
