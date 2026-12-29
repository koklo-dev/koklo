import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WindowSidebarSection } from "./window-sidebar-section.tsx";

afterEach(cleanup);

const LABEL = "Deliverables";

describe("a screen's entries in the window's sidebar", () => {
  it("lists content under an entry, one step in, with a count or a word at the end (KO-502)", async () => {
    const open = vi.fn();
    render(
      <WindowSidebarSection
        label={LABEL}
        entries={[
          {
            id: "functional",
            label: "Fonctionnel",
            icon: "checklist",
            count: 20,
            onSelect: () => open("functional"),
            children: [
              { id: "a", label: "Prestations", count: "relu", onSelect: () => open("a") },
              { id: "b", label: "Rappels", count: 3, current: true, onSelect: () => open("b") },
            ],
          },
          { id: "data", label: "Données", icon: "database", disabled: true, onSelect: open },
        ]}
      />,
    );
    const nested = screen.getByRole("list", { name: "Fonctionnel" });
    expect(
      within(nested)
        .getAllByRole("button")
        .map((entry) => entry.textContent),
    ).toEqual(["Prestationsrelu", "Rappels3"]);
    expect(
      within(nested)
        .getByRole("button", { name: /^Rappels/ })
        .getAttribute("aria-current"),
    ).toBe("page");
    // The nested entries hold no icon of their own.
    expect(nested.querySelector(".ko-icon")).toBeNull();
    await userEvent.click(within(nested).getByRole("button", { name: /^Prestations/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Données/ }));
    expect(open.mock.calls).toEqual([["a"]]);
  });
});
