import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button.tsx";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { IconButton } from "./icon-button.tsx";
import { Menu } from "./menu.tsx";

function DialogHarness({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Retirer Léa</Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Retirer Léa du projet ?"
        description="Elle perd l’accès au portail."
        confirmLabel="Retirer Léa"
        cancelLabel="Annuler"
        tone="danger"
        onConfirm={onConfirm}
      />
    </>
  );
}

describe("ConfirmDialog", () => {
  it("asks the question, focuses cancel, closes on Escape and gives focus back", async () => {
    const user = userEvent.setup();
    const confirm = vi.fn();
    render(<DialogHarness onConfirm={confirm} />);
    const opener = screen.getByRole("button", { name: "Retirer Léa" });
    await user.click(opener);
    const dialog = screen.getByRole("alertdialog", { name: "Retirer Léa du projet ?" });
    expect(dialog.textContent).toContain("Elle perd l’accès au portail.");
    expect(document.activeElement?.textContent).toBe("Annuler");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("confirms with the verb button, in red for a removal", async () => {
    const user = userEvent.setup();
    const confirm = vi.fn();
    render(<DialogHarness onConfirm={confirm} />);
    await user.click(screen.getByRole("button", { name: "Retirer Léa" }));
    const action = screen.getAllByRole("button", { name: "Retirer Léa" }).at(-1);
    expect(action?.className).toContain("ko-button--danger");
    if (action) await user.click(action);
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("Menu", () => {
  it("opens under its button, moves with the arrows and selects", async () => {
    const user = userEvent.setup();
    const pick = vi.fn();
    render(
      <Menu
        trigger={<IconButton icon="more_horiz" label="Plus d’actions" />}
        entries={[
          {
            id: "recette",
            label: "Recette",
            icon: "cloud_done",
            selected: true,
            onSelect: () => pick("recette"),
          },
          { id: "prod", label: "Production", icon: "public", onSelect: () => pick("prod") },
          { kind: "separator", id: "sep" },
          {
            id: "local",
            label: "Développement local",
            hint: "non suivi",
            onSelect: () => pick("local"),
          },
          {
            id: "remove",
            label: "Retirer",
            tone: "danger",
            disabled: true,
            onSelect: () => pick("remove"),
          },
        ]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Plus d’actions" }));
    const menu = screen.getByRole("menu");
    expect(screen.getAllByRole("menuitem")).toHaveLength(4);
    expect(screen.getByRole("menuitem", { name: /Recette/ }).hasAttribute("data-selected")).toBe(
      true,
    );
    expect(menu.querySelector(".ko-menu__hint")?.textContent).toBe("non suivi");
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(pick).toHaveBeenCalledWith("prod");
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
