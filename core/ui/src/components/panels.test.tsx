import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button.tsx";
import { CommandDialog } from "./command-dialog.tsx";
import { ContextMenu } from "./context-menu.tsx";
import { Popover } from "./popover.tsx";
import { Switch } from "./switch.tsx";

describe("Popover", () => {
  it("opens a named panel under its button, closes on Escape and gives focus back", async () => {
    const user = userEvent.setup();
    render(
      <Popover label="Notifications" trigger={<Button>Cloche</Button>}>
        <Button>Tout marquer comme lu</Button>
      </Popover>,
    );
    const opener = screen.getByRole("button", { name: "Cloche" });
    await user.click(opener);
    expect(opener.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("dialog", { name: "Notifications" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe("ContextMenu", () => {
  it("opens on right-click with its entries and runs the chosen one", async () => {
    const user = userEvent.setup();
    const wallpaper = vi.fn();
    render(
      <ContextMenu
        label="Bureau"
        entries={[
          {
            id: "wallpaper",
            icon: "wallpaper",
            label: "Changer le fond d’écran",
            onSelect: wallpaper,
          },
          { kind: "separator", id: "sep" },
          { id: "account", label: "Mon compte", onSelect: () => {}, hint: "⌘," },
        ]}
      >
        <div data-testid="area" />
      </ContextMenu>,
    );
    fireEvent.contextMenu(screen.getByTestId("area"), { clientX: 40, clientY: 40 });
    const menu = await screen.findByRole("menu", { name: "Bureau" });
    expect(menu.querySelectorAll("[role=menuitem]")).toHaveLength(2);
    await user.click(screen.getByRole("menuitem", { name: "Changer le fond d’écran" }));
    expect(wallpaper).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

function SwitchHarness() {
  const [on, setOn] = useState(false);
  return (
    <Switch checked={on} onCheckedChange={setOn} aria-label="Ne pas déranger">
      <span>{on ? "oui" : "non"}</span>
    </Switch>
  );
}

describe("Switch", () => {
  it("toggles and says its state", async () => {
    const user = userEvent.setup();
    render(<SwitchHarness />);
    const control = screen.getByRole("switch", { name: "Ne pas déranger" });
    expect(control.getAttribute("aria-checked")).toBe("false");
    await user.click(control);
    expect(control.getAttribute("aria-checked")).toBe("true");
    expect(control.querySelector(".ko-switch__track")?.getAttribute("data-state")).toBe("on");
  });
});

function CommandHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Rechercher</Button>
      <CommandDialog open={open} onOpenChange={setOpen} label="Rechercher partout">
        <input aria-label="Recherche" />
      </CommandDialog>
    </>
  );
}

describe("CommandDialog", () => {
  it("traps focus, closes on Escape and gives focus back", async () => {
    const user = userEvent.setup();
    render(<CommandHarness />);
    const opener = screen.getByRole("button", { name: "Rechercher" });
    await user.click(opener);
    expect(screen.getByRole("dialog", { name: "Rechercher partout" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Recherche" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});
