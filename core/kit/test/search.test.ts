import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import {
  defineSearch,
  manifestIssues,
  runOperation,
  searchInput,
  searchOperationOf,
  searchOutput,
  validateModules,
} from "../src/index.ts";
import { searchIssues } from "../src/search.ts";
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
  const extended = (input: z.ZodRawShape) =>
    defineSearch({
      module: "tickets",
      permission: "tickets.read",
      input: searchInput.extend(input) as unknown as typeof searchInput,
      output: searchOutput.extend({ total: z.number() }),
      run: async () => ({ items: [], total: 0 }),
    });
  const issuesOf = (op: ReturnType<typeof extended>) =>
    searchIssues({ id: "tickets", operations: [op] });

  it("takes a module's own optional fields, never a required one", () => {
    expect(issuesOf(extended({ page: z.number().optional() }))).toEqual([]);
    expect(issuesOf(extended({ page: z.number() }))).toHaveLength(1);
  });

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
