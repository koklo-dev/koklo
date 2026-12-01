import { specBatchSubmitInputSchema } from "@koklo/contract";
import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADR_ROWS,
  renderArchitecture,
  serveArchitecture,
  serveDecisions,
} from "./support/architecture.tsx";
import { commitOnSubmit } from "./support/technical.tsx";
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

/** TK-115h : accepter d'un coup les décisions enregistrées « proposées » (recette staging). */
beforeEach(() => {
  resetWebMocks();
  polyfillRadix();
  watchUrl();
});

const proposed = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    ...ADR_ROWS[1],
    specId: `ADR-${String(index + 1).padStart(3, "0")}`,
  })) as typeof ADR_ROWS;

const open = (role: Parameters<typeof serveArchitecture>[0] = "owner", rows = ADR_ROWS) => {
  serveArchitecture(role);
  serveDecisions(rows);
  commitOnSubmit(procedures.specBatchSubmit);
  renderArchitecture({ search: "tab=decisions" });
  return screen.findByRole("region", { name: "Décisions de l'architecture" });
};
const sent = () => procedures.specBatchSubmit.mock.calls[0]?.[0];

describe("Accepter les décisions proposées", () => {
  it("une confirmation, puis un seul lot qui passe chaque décision proposée à « Acceptée »", async () => {
    await open("owner", proposed(120));
    await userEvent.click(
      await screen.findByRole("button", { name: "Accepter les 120 décisions proposées" }),
    );
    const dialog = await screen.findByRole("alertdialog", { name: "Accepter 120 décisions ?" });
    expect(procedures.specBatchSubmit).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Accepter" }));
    await waitFor(() => expect(procedures.specBatchSubmit).toHaveBeenCalledTimes(1));
    expect(specBatchSubmitInputSchema.safeParse(sent()).success).toBe(true);
    const { operations } = sent() as { operations: unknown[] };
    expect(operations).toHaveLength(120);
    expect(operations[119]).toEqual({ kind: "adr.update", specId: "ADR-120", status: "acceptee" });
    expect(await screen.findAllByText(/120 décisions acceptées/)).not.toHaveLength(0);
  });

  it("au-delà de 200, un lot de 200 et la confirmation le dit", async () => {
    await open("owner", proposed(230));
    await userEvent.click(
      await screen.findByRole("button", { name: "Accepter les 230 décisions proposées" }),
    );
    const dialog = await screen.findByRole("alertdialog", { name: "Accepter 200 décisions ?" });
    expect(dialog).toHaveTextContent("200 à la fois : le bouton reprendra pour les 30 autres.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Accepter" }));
    await waitFor(() => expect(procedures.specBatchSubmit).toHaveBeenCalledTimes(1));
    expect((sent() as { operations: unknown[] }).operations).toHaveLength(200);
  });

  it("une seule décision proposée ; « Annuler » n'écrit rien", async () => {
    await open();
    await userEvent.click(
      await screen.findByRole("button", { name: "Accepter la décision proposée" }),
    );
    const dialog = await screen.findByRole("alertdialog", { name: "Accepter 1 décision ?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(procedures.specBatchSubmit).not.toHaveBeenCalled();
  });

  it("aucune décision proposée, ou un rôle qui lit seulement : pas de bouton", async () => {
    await open(
      "owner",
      ADR_ROWS.filter((row) => row.status !== "proposee"),
    );
    expect(screen.queryByRole("button", { name: /^Accepter/ })).toBeNull();
  });

  it("designer : pas de bouton", async () => {
    await open("designer");
    expect(screen.queryByRole("button", { name: /^Accepter/ })).toBeNull();
  });
});
