import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { SearchNoResults } from "./empty-state.tsx";
import { SearchField } from "./search-field.tsx";

function Harness({ shortcut }: { shortcut?: string | null }) {
  const [value, setValue] = useState("");
  return (
    <>
      <input aria-label="Autre champ" />
      <SearchField
        value={value}
        onChange={setValue}
        label="Rechercher une fonctionnalité"
        placeholder="Rechercher"
        clearLabel="Effacer la recherche"
        shortcut={shortcut}
      />
    </>
  );
}

describe("SearchField", () => {
  it("is focused by the / shortcut, unless the person is typing elsewhere", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const field = screen.getByRole("searchbox", { name: "Rechercher une fonctionnalité" });
    expect(field.getAttribute("aria-keyshortcuts")).toBe("/");
    await user.click(screen.getByRole("textbox", { name: "Autre champ" }));
    await user.keyboard("/");
    expect(document.activeElement).not.toBe(field);
    (document.activeElement as HTMLElement).blur();
    await user.keyboard("/");
    expect(document.activeElement).toBe(field);
    expect((field as HTMLInputElement).value).toBe("");
  });

  it("clears with the clear button and with Escape", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const field = screen.getByRole("searchbox") as HTMLInputElement;
    await user.type(field, "fidélité");
    expect(field.value).toBe("fidélité");
    await user.click(screen.getByRole("button", { name: "Effacer la recherche" }));
    expect(field.value).toBe("");
    expect(document.activeElement).toBe(field);
    await user.type(field, "sms{Escape}");
    expect(field.value).toBe("");
  });

  it("can turn the shortcut off", async () => {
    const user = userEvent.setup();
    render(<Harness shortcut={null} />);
    await user.keyboard("/");
    expect(document.activeElement).toBe(document.body);
    expect(screen.getByRole("searchbox").hasAttribute("aria-keyshortcuts")).toBe(false);
  });
});

describe("SearchNoResults", () => {
  it("offers to ask Koklo and to clear the search", async () => {
    const user = userEvent.setup();
    const ask = vi.fn();
    const clear = vi.fn();
    render(
      <SearchNoResults
        title="Aucune fonctionnalité pour « fidélité »"
        askLabel="Demander à Koklo"
        onAsk={ask}
        clearLabel="Effacer"
        onClear={clear}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Aucune fonctionnalité pour « fidélité »" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Demander à Koklo" }));
    await user.click(screen.getByRole("button", { name: "Effacer" }));
    expect(ask).toHaveBeenCalledOnce();
    expect(clear).toHaveBeenCalledOnce();
  });
});
