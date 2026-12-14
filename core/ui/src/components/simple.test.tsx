import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppTile } from "./app-tile.tsx";
import { Button } from "./button.tsx";
import { EmptyState } from "./empty-state.tsx";
import { ErrorState } from "./error-state.tsx";
import { IconButton } from "./icon-button.tsx";
import { SkeletonList } from "./skeleton.tsx";

describe("simple components", () => {
  it("Button: a person's action is ink, Koklo's is purple, and icons stay out of the name", () => {
    render(
      <>
        <Button variant="primary">Valider la version 0.1.0</Button>
        <Button variant="koklo" icon="auto_awesome" trailingIcon="expand_more" size="sm">
          Proposer avec Koklo
        </Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Valider la version 0.1.0" }).className).toContain(
      "ko-button--primary",
    );
    const koklo = screen.getByRole("button", { name: "Proposer avec Koklo" });
    expect(koklo.className).toContain("ko-button--koklo");
    expect(koklo.getAttribute("type")).toBe("button");
  });

  it("IconButton: needs a label, used as its name and tooltip", () => {
    render(<IconButton icon="close" label="Fermer" size="sm" variant="outline" />);
    const button = screen.getByRole("button", { name: "Fermer" });
    expect(button.getAttribute("title")).toBe("Fermer");
  });

  it("EmptyState and ErrorState say what happened and what comes next", () => {
    render(
      <>
        <EmptyState
          visual={<AppTile color="orange" icon="confirmation_number" />}
          title="Pas encore de tickets"
          description="Les tickets se créent à partir de la version signée."
          actions={<Button>Créer à la main</Button>}
        />
        <ErrorState
          title="GitHub ne répond pas."
          description="Koklo réessaie dans 30 s."
          action={<Button>Réessayer</Button>}
        />
      </>,
    );
    expect(screen.getByRole("heading", { name: "Pas encore de tickets" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "GitHub ne répond pas. Koklo réessaie dans 30 s.",
    );
  });

  it("SkeletonList is announced once and its ghost lines are hidden", () => {
    render(<SkeletonList label="Chargement des tickets" rows={4} />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.textContent).toBe("Chargement des tickets");
    expect(status.querySelectorAll(".ko-skeleton-list__row")).toHaveLength(4);
  });
});
