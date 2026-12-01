import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderArchitecture, serveArchitecture, serveDecisions } from "./support/architecture.tsx";
import { PROJECT_ID, renderTechnical, serveTechnical, techSection } from "./support/technical.tsx";
import { polyfillRadix, resetWebMocks, watchUrl } from "./support/web-mocks.ts";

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

/** TK-115k : un élément cité dans un texte ou une pastille s'ouvre depuis l'interface (recette staging). */
beforeEach(() => {
  resetWebMocks();
  polyfillRadix();
  watchUrl();
});

const base = `/projects/${PROJECT_ID}/spec`;

describe("liens vers les éléments cités", () => {
  it("document : une décision, un composant et une fonctionnalité cités deviennent des liens", async () => {
    serveTechnical("owner", {
      sections: [
        techSection(1, "objet", "validee", "Voir ADR-002 et C-api pour F-001, sans T-ni lien."),
      ],
    });
    renderTechnical({ search: "tab=document&s=objet" });
    expect(await screen.findByRole("link", { name: "ADR-002" })).toHaveAttribute(
      "href",
      `${base}/architecture?tab=decisions&d=ADR-002`,
    );
    expect(screen.getByRole("link", { name: "C-api" })).toHaveAttribute(
      "href",
      `${base}/architecture?tab=components&c=C-api`,
    );
    expect(screen.getByRole("link", { name: "F-001" })).toHaveAttribute(
      "href",
      `${base}/functional?tab=features&sel=F-001`,
    );
  });

  it("fiche d'une décision : les pastilles liées s'ouvrent", async () => {
    serveArchitecture("owner");
    serveDecisions();
    renderArchitecture({ search: "tab=decisions" });
    const fiche = await screen.findByRole("article", { name: "Décision" });
    expect(within(fiche).getByRole("link", { name: /Composant C-api/ })).toHaveAttribute(
      "href",
      `${base}/architecture?tab=components&c=C-api`,
    );
  });
});
