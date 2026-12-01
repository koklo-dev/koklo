import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inputsOf } from "./support/features.tsx";
import { type Fake, fake, serveProposals } from "./support/proposals.tsx";
import { renderTechnical, serveTechnical } from "./support/technical.tsx";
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

/** TK-115e : l'option d'un choix de la stack se décide en relecture, comme le reste du cahier technique. */
const LATER = "À trancher plus tard";

const choice = (
  n: number,
  over: Record<string, unknown> = {},
  fields: Partial<Fake> = {},
): Fake => {
  const content = {
    role: `Outil ${n}`,
    status: "open",
    recommended: "Brevo",
    components: ["C-sms"],
    options: ["Brevo", "Twilio"],
    criteria: [{ label: "Données en UE", values: ["Oui", "Non"] }],
    why: "À comparer.",
    requirements: [],
    decisions: [],
    ...over,
  };
  return fake(n, { kind: "stack", zone: "Stack", title: content.role, content, ...fields });
};

const review = (items: Fake[]) => {
  serveProposals(items);
  renderTechnical({ search: "view=review" });
};
const group = () => screen.findByRole("radiogroup", { name: "Option retenue" });
const radio = async (name: string | RegExp) => within(await group()).getByRole("radio", { name });
const accept = () => screen.getByRole("button", { name: /^Accepter(?! les)/ });
const sent = () => inputsOf(procedures.proposalDecide) as Array<Record<string, unknown>>;
const decided = () => waitFor(() => expect(procedures.proposalDecide).toHaveBeenCalled());

beforeEach(() => {
  resetWebMocks();
  polyfillRadix();
  watchUrl();
  serveTechnical("owner");
});

// biome-ignore lint/complexity/noExcessiveLinesPerFunction: suite de cas, un test par comportement
describe("Relecture d'un choix : option retenue (TK-115e)", () => {
  it("la recommandée est cochée ; « Accepter » part sans correction (le serveur la retient)", async () => {
    review([choice(1)]);
    expect(await radio(/Brevo.*Recommandé/)).toBeChecked();
    expect(await radio("Twilio")).not.toBeChecked();
    expect(await radio(LATER)).not.toBeChecked();
    expect(screen.getByText(/enregistre l'option cochée/)).toBeVisible();
    await userEvent.click(accept());
    await decided();
    expect(sent()[0]).toMatchObject({ decision: "accept" });
    expect(sent()[0]).not.toHaveProperty("edited");
  });

  it("une autre option cochée : « Accepter » l'envoie comme choix retenu", async () => {
    review([choice(1)]);
    await userEvent.click(await radio("Twilio"));
    await userEvent.click(accept());
    await decided();
    expect(sent()[0]?.edited).toMatchObject({
      status: "chosen",
      choice: "Twilio",
      recommended: "Brevo",
    });
  });

  it("« À trancher plus tard » : accepté ouvert, sans choix", async () => {
    review([choice(1, { status: "chosen", choice: "Twilio" })]);
    expect(await radio("Twilio")).toBeChecked();
    await userEvent.click(await radio(LATER));
    await userEvent.click(accept());
    await decided();
    expect(sent()[0]?.edited).toMatchObject({ status: "open" });
    expect(sent()[0]?.edited).not.toHaveProperty("choice");
  });

  it("raccourci A après avoir coché : la même option part", async () => {
    review([choice(1)]);
    await userEvent.click(await radio("Twilio"));
    await userEvent.keyboard("a");
    await decided();
    expect(sent()[0]?.edited).toMatchObject({ choice: "Twilio" });
  });

  it("sans recommandation : « À trancher plus tard » est cochée", async () => {
    review([choice(1, { recommended: undefined })]);
    expect(await radio(LATER)).toBeChecked();
  });

  it("un choix retenu hors des options reste proposé et coché", async () => {
    review([choice(1, { status: "chosen", choice: "Brevo (offre Pro)" })]);
    expect(await radio("Brevo (offre Pro)")).toBeChecked();
  });

  it("accepté : l'option retenue se lit, plus rien ne se coche", async () => {
    review([choice(1, { status: "chosen", choice: "Twilio" }, { status: "accepted" })]);
    expect(await radio("Twilio")).toBeChecked();
    for (const item of within(await group()).getAllByRole("radio")) expect(item).toBeDisabled();
    expect(screen.queryByText(/enregistre l'option cochée/)).toBeNull();
  });

  it("rejeté : pas d'option à décider", async () => {
    review([choice(1, {}, { status: "rejected" })]);
    await screen.findByRole("article");
    expect(screen.queryByRole("radiogroup", { name: "Option retenue" })).toBeNull();
  });

  it("une opération n'a pas de choix à retenir", async () => {
    review([fake(1, { kind: "op", title: "booking.create", content: { name: "booking.create" } })]);
    await screen.findByRole("article");
    expect(screen.queryByRole("radiogroup", { name: "Option retenue" })).toBeNull();
  });
});

describe("« Accepter les restantes » d'un groupe de choix (TK-115e)", () => {
  const many = () => Array.from({ length: 31 }, (_, i) => choice(i + 1));
  const acceptGroup = () => screen.findByRole("button", { name: /Accepter les \d+ restantes/ });

  it("envoie d'abord l'option cochée à la main, puis accepte le reste avec le bon compte", async () => {
    review(many());
    await userEvent.click(await radio("Twilio"));
    await userEvent.click(await acceptGroup());
    await waitFor(() => expect(procedures.proposalDecideMany).toHaveBeenCalledTimes(1));
    expect(sent()).toHaveLength(1);
    expect(sent()[0]?.edited).toMatchObject({ choice: "Twilio" });
    expect(inputsOf(procedures.proposalDecideMany)[0]).toMatchObject({ expectedPending: 30 });
  });

  it("sans option cochée à la main : seul le geste de groupe part", async () => {
    review(many());
    await group();
    await userEvent.click(await acceptGroup());
    await waitFor(() => expect(procedures.proposalDecideMany).toHaveBeenCalledTimes(1));
    expect(procedures.proposalDecide).not.toHaveBeenCalled();
    expect(inputsOf(procedures.proposalDecideMany)[0]).toMatchObject({ expectedPending: 31 });
  });
});

describe("Relecture d'un choix : tableau comparatif (TK-115g)", () => {
  const table = () => screen.findByRole("table", { name: "Options comparées" });
  const columns = async () =>
    within(await table())
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent);

  it("critères en lignes, options en colonnes, la recommandée mise en avant", async () => {
    review([choice(1)]);
    expect(await columns()).toEqual(["Critère", "BrevoRecommandé", "Twilio"]);
    expect(within(await table()).getByRole("row", { name: "Données en UE Oui Non" })).toBeVisible();
  });

  it("la colonne mise en avant suit l'option cochée", async () => {
    review([choice(1)]);
    await userEvent.click(await radio("Twilio"));
    expect(await columns()).toEqual(["Critère", "Brevo", "TwilioChoisi"]);
  });

  it("« À trancher plus tard » : la recommandée reste repérée", async () => {
    review([choice(1)]);
    await userEvent.click(await radio(LATER));
    expect(await columns()).toEqual(["Critère", "BrevoRecommandé", "Twilio"]);
  });

  it("le choix suit le tableau, puis « En clair » et les liens nommés", async () => {
    review([choice(1, { plain: "Les rappels.", requirements: ["NFR-001"] })]);
    const radios = await group();
    const grid = await table();
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(grid, radios)).toBe(true);
    expect(follows(radios, screen.getByText("Les rappels."))).toBe(true);
    for (const label of ["Pour les composants", "Exigences visées"]) {
      expect(screen.getByText(label)).toBeVisible();
    }
  });

  it("rejeté : le tableau reste, sans option à décider", async () => {
    review([choice(1, {}, { status: "rejected" })]);
    expect(await columns()).toEqual(["Critère", "BrevoRecommandé", "Twilio"]);
  });
});
