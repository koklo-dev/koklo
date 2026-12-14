import { describe, expect, expectTypeOf, it } from "vitest";
import {
  defineSearch,
  manifestIssues,
  runOperation,
  searchOperationOf,
  validateModules,
} from "../src/index.ts";
import { fakeContext, moduleOf, operation } from "./helpers.ts";

const ticketsSearch = defineSearch({
  module: "tickets",
  permission: "tickets.read",
  async run({ input }) {
    return {
      items: [
        {
          id: "TK-110",
          title: `TK-110 · ${input.query}`,
          detail: { key: "tickets.search.inSprint", params: { sprint: 2 } },
          app: "tickets",
          path: "/tickets/TK-110",
        },
      ],
    };
  },
});

describe("search source of a module (KO-011)", () => {
  it("is a read named <module>.search with the shared input and output", async () => {
    expectTypeOf(ticketsSearch.id).toEqualTypeOf<"tickets.search">();
    expect(ticketsSearch.effect).toBe("read");
    const output = await runOperation(ticketsSearch, { query: "  annul " }, fakeContext());
    expect(output.items).toEqual([
      {
        id: "TK-110",
        title: "TK-110 · annul",
        detail: { key: "tickets.search.inSprint", params: { sprint: 2 } },
        app: "tickets",
        path: "/tickets/TK-110",
      },
    ]);
  });

  it("refuses an empty query", async () => {
    await expect(runOperation(ticketsSearch, { query: "  " }, fakeContext())).rejects.toThrow(
      /Invalid input for tickets.search/,
    );
  });

  it("is found on the module that declares it, and optional", () => {
    const tickets = moduleOf("tickets", { operations: [ticketsSearch] });
    expect(searchOperationOf(tickets)).toBe(ticketsSearch);
    expect(searchOperationOf(moduleOf("journal"))).toBeUndefined();
    expect(() => validateModules([tickets], { enabled: ["tickets"] })).not.toThrow();
  });

  it("refuses a search written without defineSearch", () => {
    const tickets = moduleOf("tickets", {
      operations: [operation("tickets.search", "tickets.read")],
    });
    expect(manifestIssues([tickets])).toContain(
      "Operation tickets.search is the module's search: declare it with defineSearch({ module, permission, run }).",
    );
  });
});
