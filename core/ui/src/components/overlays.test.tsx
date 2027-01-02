import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button.tsx";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { IconButton } from "./icon-button.tsx";
import { LayerProvider } from "./layer.tsx";
import { Menu } from "./menu.tsx";
import { Modal } from "./modal.tsx";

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
  it("shows a note and a group of choices, one checked, picked with the keyboard", async () => {
    const user = userEvent.setup();
    const pick = vi.fn();
    render(
      <Menu
        trigger={<IconButton icon="more_horiz" label="Versions" />}
        entries={[
          { kind: "label", id: "intro", label: "Choisissez la version suivie." },
          {
            kind: "radio",
            id: "versions",
            label: "Versions du projet",
            value: "0.1.0",
            onValueChange: pick,
            items: [
              { id: "0.1.0", label: "v0.1.0" },
              { id: "0.2.0", label: "v0.2.0" },
            ],
          },
        ]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Versions" }));
    expect(screen.getByText("Choisissez la version suivie.")).toBeDefined();
    expect(screen.getByRole("group", { name: "Versions du projet" })).toBeDefined();
    const radios = screen.getAllByRole("menuitemradio");
    expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(pick).toHaveBeenCalledWith("0.2.0");
  });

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

function ModalHarness() {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Nouveau projet</Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="Nouveau projet"
        subtitle="Un nom suffit."
        glyph="add"
        closeLabel="Fermer"
        initialFocus={field}
      >
        <label>
          Nom du projet
          <input ref={field} />
        </label>
      </Modal>
    </>
  );
}

describe("Modal", () => {
  it("opens on its first field, is named by its title, closes on Escape and gives focus back", async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    const opener = screen.getByRole("button", { name: "Nouveau projet" });
    await user.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Nouveau projet" });
    expect(dialog.textContent).toContain("Un nom suffit.");
    expect(document.activeElement).toBe(screen.getByLabelText("Nom du projet"));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("is a plain centred dialog without a tile when given no glyph (FinVersionsSoumettre)", () => {
    render(
      <Modal open onOpenChange={() => {}} title="Titre" closeLabel="Fermer">
        Contenu
      </Modal>,
    );
    const dialog = screen.getByRole("dialog", { name: "Titre" });
    expect(dialog.classList.contains("ko-modal--plain")).toBe(true);
    expect(dialog.querySelector(".ko-modal__tile")).toBeNull();
  });

  it("stacks a request to answer under its tile, without a close button (FinAgentsAutoriser)", () => {
    render(
      <Modal open onOpenChange={() => {}} title="Demande" closeLabel="Fermer" glyph="add" stacked>
        Contenu
      </Modal>,
    );
    const dialog = screen.getByRole("dialog", { name: "Demande" });
    expect(dialog.classList.contains("ko-modal--stacked")).toBe(true);
    expect(screen.queryByRole("button", { name: "Fermer" })).toBeNull();
  });

  it("keeps the window's own look without a tile when told it is not plain (FinParNouvelle)", () => {
    render(
      <Modal
        open
        onOpenChange={() => {}}
        title="Titre"
        closeLabel="Fermer"
        plain={false}
        lift={230}
      >
        Contenu
      </Modal>,
    );
    const dialog = screen.getByRole("dialog", { name: "Titre" });
    expect(dialog.classList.contains("ko-modal--plain")).toBe(false);
    expect(dialog.querySelector(".ko-modal__tile")).toBeNull();
    expect(dialog.style.getPropertyValue("--ko-modal-lift")).toBe("230px");
  });

  it("closes with its close button", async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    await user.click(screen.getByRole("button", { name: "Nouveau projet" }));
    await user.click(screen.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

/** A root handed over from a ref, as the shell does, with a window open on the first render. */
function FirstRenderRoot() {
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  return (
    <div ref={setLayer} data-testid="root">
      <LayerProvider container={layer}>
        <Modal open onOpenChange={() => {}} title="Titre" glyph="bolt" closeLabel="Fermer">
          Contenu
        </Modal>
      </LayerProvider>
    </div>
  );
}

describe("LayerProvider", () => {
  it("holds the overlays in the themed element instead of the body", () => {
    const themed = document.createElement("div");
    themed.dataset.theme = "dark";
    document.body.append(themed);
    render(
      <LayerProvider container={themed}>
        <Modal open onOpenChange={() => {}} title="Titre" glyph="bolt" closeLabel="Fermer">
          Contenu
        </Modal>
      </LayerProvider>,
    );
    expect(themed.contains(screen.getByRole("dialog"))).toBe(true);
    themed.remove();
  });

  // The shell hands its root over from a ref: an overlay open on the first render must not stop in document.body.
  it("never goes through the body, even open on the first render", () => {
    const observer = new MutationObserver(() => {});
    observer.observe(document.body, { childList: true });
    render(<FirstRenderRoot />);
    const added = observer.takeRecords().flatMap((record) => [...record.addedNodes]);
    observer.disconnect();
    expect(added.some((node) => (node as Element).matches('[class^="ko-modal"]'))).toBe(false);
    expect(screen.getByTestId("root").contains(screen.getByRole("dialog"))).toBe(true);
  });
});
