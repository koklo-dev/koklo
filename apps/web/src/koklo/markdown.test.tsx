import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blocksOf, KokloMarkdown } from "./markdown.tsx";

afterEach(cleanup);

describe("what Koklo writes in a thread (KO-206)", () => {
  it("reads paragraphs, lists and a table", () => {
    const blocks = blocksOf(
      [
        "Here is the plan.",
        "",
        "- first",
        "- second",
        "",
        "| Page | State |",
        "| --- | --- |",
        "| Need | written |",
        "| Goals | empty |",
        "",
        "1. one",
        "2. two",
      ].join("\n"),
    );
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list", "table", "list"]);
    expect(blocks[2]).toEqual({
      kind: "table",
      header: ["Page", "State"],
      rows: [
        ["Need", "written"],
        ["Goals", "empty"],
      ],
    });
    expect(blocks[3]).toMatchObject({ ordered: true, items: ["one", "two"] });
  });

  it("draws a table with the shared table, and never turns text into HTML", () => {
    render(
      <KokloMarkdown
        tableLabel="Koklo's table"
        text={
          "| Page | State |\n| --- | --- |\n| **Need** | <b>x</b> |\n\n<img src=x onerror=alert(1)>"
        }
      />,
    );
    const table = screen.getByRole("table", { name: "Koklo's table" });
    expect(table.textContent).toContain("Need");
    expect(table.querySelector("b")).toBeNull();
    expect(table.querySelector("strong")?.textContent).toBe("Need");
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
  });

  it("gives two identical table rows their own keys", () => {
    const errors: unknown[][] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args) => {
      errors.push(args);
    });
    render(
      <KokloMarkdown
        tableLabel="Koklo's table"
        text={"| Page | State |\n| --- | --- |\n| Need | empty |\n| Need | empty |"}
      />,
    );
    spy.mockRestore();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(errors.filter((args) => String(args[0]).includes("same key"))).toEqual([]);
  });
});
