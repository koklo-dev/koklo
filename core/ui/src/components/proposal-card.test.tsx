import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ProposalCard } from "./proposal-card.tsx";

describe("ProposalCard", () => {
  it("lets the person dismiss, edit or accept, and shows why Koklo proposes it on request", async () => {
    const user = userEvent.setup();
    const handlers = { onDismiss: vi.fn(), onEdit: vi.fn(), onAccept: vi.fn() };
    render(
      <ProposalCard
        context="Fonctionnel › F-003 · Annuler un rendez-vous"
        kind="Nouveau critère"
        reason="Marie a demandé ce cas pendant la relecture."
        note="Rien ne change sans votre accord"
        labels={{
          dismiss: "Ignorer",
          edit: "Modifier",
          accept: "Appliquer",
          why: "Pourquoi Koklo le propose",
        }}
        {...handlers}
      >
        Après 24 h, le bouton explique pourquoi l’annulation est fermée.
      </ProposalCard>,
    );
    const why = screen.getByRole("button", { name: "Pourquoi Koklo le propose" });
    expect(why.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("Marie a demandé ce cas pendant la relecture.").hidden).toBe(true);
    await user.click(why);
    expect(why.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Marie a demandé ce cas pendant la relecture.").hidden).toBe(false);

    const accept = screen.getByRole("button", { name: "Appliquer" });
    expect(accept.className).toContain("ko-button--primary");
    await user.click(accept);
    await user.click(screen.getByRole("button", { name: "Modifier" }));
    await user.click(screen.getByRole("button", { name: "Ignorer" }));
    expect(handlers.onAccept).toHaveBeenCalledOnce();
    expect(handlers.onEdit).toHaveBeenCalledOnce();
    expect(handlers.onDismiss).toHaveBeenCalledOnce();
  });
});
