import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Segmented } from "./segmented.tsx";
import { Tabs } from "./tabs.tsx";

describe("Tabs", () => {
  it("shows one panel at a time and moves with the arrow keys", async () => {
    const user = userEvent.setup();
    render(
      <Tabs
        label="Vue"
        appearance="segmented"
        items={[
          { value: "sheet", label: "Fiche", content: <p>La fiche lisible</p> },
          { value: "yaml", label: "YAML", content: <pre>id: F-003</pre> },
        ]}
      />,
    );
    expect(screen.getByRole("tablist", { name: "Vue" }).className).toContain("ko-segmented");
    expect(screen.getByRole("tabpanel").textContent).toBe("La fiche lisible");
    await user.click(screen.getByRole("tab", { name: "Fiche" }));
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "YAML" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").textContent).toBe("id: F-003");
  });

  it("uses the underlined look for the parts of one item", () => {
    render(
      <Tabs
        label="Ticket"
        items={[
          { value: "build", label: "À construire", content: "a" },
          { value: "history", label: "Historique", content: "b" },
        ]}
      />,
    );
    expect(screen.getByRole("tablist").className).toContain("ko-tabs__list");
  });
});

function SegmentedHarness() {
  const [value, setValue] = useState("side");
  return (
    <Segmented
      label="Comparaison"
      value={value}
      onValueChange={setValue}
      options={[
        { value: "side", label: "Côte à côte" },
        { value: "overlay", label: "Superposé" },
      ]}
    />
  );
}

describe("Segmented", () => {
  it("is a radio group: one choice, chosen with a click or the arrows", async () => {
    const user = userEvent.setup();
    render(<SegmentedHarness />);
    expect(screen.getByRole("radiogroup", { name: "Comparaison" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Côte à côte" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    await user.click(screen.getByRole("radio", { name: "Superposé" }));
    expect(screen.getByRole("radio", { name: "Superposé" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    // Radix moves focus on the next tick and checks the radio while the arrow is still down.
    await user.keyboard("{ArrowLeft>}");
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Côte à côte" }).getAttribute("aria-checked")).toBe(
        "true",
      ),
    );
    await user.keyboard("{/ArrowLeft}");
  });
});
