import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { sectionBlocks } from "./window-sidebar.tsx";
import { SharedSidebarHeader, WindowSidebarSection } from "./window-sidebar-section.tsx";

afterEach(cleanup);

const load = () => Promise.resolve({ default: () => null });
const HEADER = "Comment l’agence le construit";
const WORDS: Readonly<Record<string, string>> = {
  "functional.client.group": "Ce que fera votre site",
  "data.client.group": "Comment l’agence le construit",
  "technical.client.group": "Comment l’agence le construit",
  "architecture.client.group": "Comment l’agence le construit",
};
const t = (key: string) => WORDS[key] ?? key;

describe("sections that share a header (KO-1265)", () => {
  it("gathers them where the first stands, in the deliverables' order, under one header", () => {
    const blocks = sectionBlocks(
      [
        { id: "architecture", load, group: "architecture.client.group" },
        { id: "functional", load, group: "functional.client.group" },
        { id: "data", load, group: "data.client.group" },
        { id: "technical", load, group: "technical.client.group" },
        { id: "own", load },
      ],
      t,
    );
    expect(
      blocks.map((block) => [block.header, block.sections.map((section) => section.id)]),
    ).toEqual([
      ["Comment l’agence le construit", ["data", "architecture", "technical"]],
      [undefined, ["functional"]],
      [undefined, ["own"]],
    ]);
  });

  it("leaves a section alone with its header as it was", () => {
    const blocks = sectionBlocks([{ id: "data", load, group: "data.client.group" }], t);
    expect(blocks).toEqual([
      { key: "data", sections: [{ id: "data", load, group: "data.client.group" }] },
    ]);
  });

  it("draws no header of its own inside a shared one, and keeps it as its list's name", () => {
    render(
      <SharedSidebarHeader.Provider value={true}>
        <WindowSidebarSection
          label={HEADER}
          entries={[
            { id: "data", label: "Vos données", icon: "database", onSelect: () => undefined },
          ]}
        />
      </SharedSidebarHeader.Provider>,
    );
    expect(screen.getByRole("list", { name: "Comment l’agence le construit" })).toBeTruthy();
    expect(screen.queryByText("Comment l’agence le construit")).toBeNull();
  });
});
