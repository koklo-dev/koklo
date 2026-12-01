import { screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reviewEntryLabel } from "../src/lib/review-entry-label.ts";
import { renderArchitecture, serveArchitecture } from "./support/architecture.tsx";
import { renderData, serveData } from "./support/data.tsx";
import { type Fake, fake, renderTeam, serveProposals } from "./support/proposals.tsx";
import { renderSecurity, serveSecurity } from "./support/security.tsx";
import { renderTechnical, STACK, serveTechnical } from "./support/technical.tsx";
import { polyfillRadix, procedures, resetWebMocks, watchUrl } from "./support/web-mocks.ts";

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
 * TK-115f : un bouton mène à la relecture dès qu'il reste quelque chose à relire ou à enregistrer, sur les cinq écrans
 * de la spec, sans connaître son adresse.
 */
const SAVED_BATCH = "0190cccc-0000-7000-8000-000000000099";
const accepted = (n: number, over: Partial<Fake> = {}) => fake(n, { status: "accepted", ...over });
const stack = (n: number, over: Partial<Fake> = {}) =>
  fake(n, {
    kind: "stack",
    title: `Outil ${n}`,
    content: {
      role: `Outil ${n}`,
      status: "chosen",
      choice: "Brevo",
      components: ["C-sms"],
      options: ["Brevo", "Twilio"],
      criteria: [],
      why: "À comparer.",
      requirements: [],
      decisions: [],
    },
    ...over,
  });
const toSave = (count: number) =>
  screen.findByRole("button", { name: `Relecture : ${count} à enregistrer` });
const reviewButtons = () => screen.queryAllByRole("button", { name: /^(Relire|Relecture :)/ });
const banner = () => screen.findByRole("group", { name: "Mode relecture" });
const leave = async () => {
  await banner();
  await userEvent.click(screen.getByRole("button", { name: "Quitter la relecture" }));
};

beforeEach(() => {
  resetWebMocks();
  polyfillRadix();
  watchUrl();
});

describe("libellé du bouton de relecture (TK-115f)", () => {
  it.each([
    [{ pending: 1, unsaved: 0, offered: false }, "Relire 1 proposition"],
    [{ pending: 12, unsaved: 3, offered: false }, "Relire 12 propositions"],
    [{ pending: 12, unsaved: 3, offered: true }, null],
    [{ pending: 0, unsaved: 3, offered: true }, "Relecture : 3 à enregistrer"],
    [{ pending: 0, unsaved: 0, offered: false }, null],
  ])("%o", (state, label) => {
    expect(reviewEntryLabel(state)).toBe(label);
  });
});

describe("page Technique : accès à la relecture (TK-115f)", () => {
  beforeEach(() => serveTechnical("owner"));

  it("des acceptées non enregistrées : le bouton le dit et ouvre la relecture", async () => {
    serveProposals([stack(1, { status: "accepted" }), stack(2, { status: "accepted" })]);
    renderTechnical();
    await userEvent.click(await toSave(2));
    expect(await banner()).toBeVisible();
    expect(reviewButtons()).toHaveLength(0);
  });

  it("tout est enregistré et aucun choix à trancher : aucun bouton", async () => {
    serveTechnical("owner", { choices: STACK.filter((choice) => choice.status === "chosen") });
    serveProposals([stack(1, { status: "accepted", appliedBatchId: SAVED_BATCH })]);
    renderTechnical();
    await screen.findByRole("button", { name: /Proposer avec l'agent/ });
    await waitFor(() => expect(procedures.specBatchGet).toHaveBeenCalled());
    expect(reviewButtons()).toHaveLength(0);
  });

  it("à relire : un seul bouton, celui de l'agent", async () => {
    serveProposals([stack(1)]);
    renderTechnical();
    await leave();
    await screen.findByRole("button", { name: "Relire 1 proposition" });
    expect(reviewButtons()).toHaveLength(1);
  });

  it("cahier à revoir, sans bouton d'agent dans l'en-tête : « Relire » reste offert", async () => {
    procedures.specDeliverables.mockImplementation(
      revised(procedures.specDeliverables.getMockImplementation()),
    );
    serveProposals([stack(1)]);
    renderTechnical();
    await leave();
    expect(await screen.findByRole("button", { name: "Relire 1 proposition" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Proposer les mises à jour" })).toBeVisible();
  });

  it("lancement en cours avec des arrivées : la relecture reste accessible", async () => {
    serveProposals([stack(1)], { launchStatus: "running" });
    renderTechnical();
    expect(await screen.findByRole("button", { name: "Relire 1 proposition" })).toBeVisible();
    expect(screen.getByRole("button", { name: /L'agent propose/ })).toBeVisible();
  });

  it("designer : ni bouton ni lecture des propositions", async () => {
    resetWebMocks();
    serveTechnical("designer");
    serveProposals([stack(1, { status: "accepted" })]);
    renderTechnical();
    await screen.findByRole("button", { name: /Fournisseur SMS/ });
    expect(reviewButtons()).toHaveLength(0);
    expect(procedures.proposalList).not.toHaveBeenCalled();
  });
});

type Read = ReturnType<typeof procedures.specDeliverables.getMockImplementation>;
/** Même lecture des livrables, le Technique passé « À revoir ». */
function revised(read: Read) {
  return async (input: unknown) => {
    const answer = (await read?.(input)) as { deliverables: Array<{ key: string }> };
    return {
      ...answer,
      deliverables: answer.deliverables.map((item) =>
        item.key === "technical" ? { ...item, status: "revise" } : item,
      ),
    };
  };
}

/** La liste des Règles métier existe derrière l'en-tête : une page vide suffit. */
function serveRules(): void {
  procedures.specFunctionalList.mockResolvedValue({
    items: [],
    nextCursor: null,
    previousCursor: null,
    offset: 0,
    total: 0,
  });
}

describe("les autres écrans de la spec (TK-115f)", () => {
  it.each([
    ["Fonctionnel", () => undefined, () => renderTeam("")],
    ["Règles métier", serveRules, () => renderTeam("?tab=rules")],
    ["Données", () => serveData("owner"), () => renderData()],
    ["Architecture", () => serveArchitecture("owner"), () => renderArchitecture({})],
    ["Sécurité", () => serveSecurity("owner"), () => renderSecurity()],
  ])("%s : des acceptées non enregistrées ouvrent la relecture", async (_page, serve, render) => {
    serve();
    serveProposals([accepted(1)]);
    render();
    await userEvent.click(await toSave(1));
    await waitFor(() => expect(window.location.search).toContain("view=review"));
  });
});
