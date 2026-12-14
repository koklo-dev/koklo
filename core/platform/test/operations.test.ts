import { defineModule, defineOperation, z } from "@koklo/kit";
import { ORPCError } from "@orpc/client";
import { describe, expect, expectTypeOf, it } from "vitest";
import { type OperationsClient, operationErrorOf } from "../src/client.ts";
import { contractOf, operationRoute } from "../src/operations.ts";

const notes = defineModule({
  id: "notes",
  name: "Notes",
  color: "#0f766e",
  spaces: ["product"],
  permissions: ["notes.read"],
  operations: [
    defineOperation({
      id: "notes.list",
      summary: "Lists the notes of a project.",
      permission: "notes.read",
      input: z.object({ projectId: z.uuid() }),
      output: z.array(z.object({ text: z.string() })),
      effect: "read",
      run: () => Promise.resolve([]),
    }),
  ],
});

describe("operations contract (KO-003)", () => {
  it("serves notes.list at /rpc/notes/list", () => {
    expect(operationRoute("notes.list")).toEqual({ module: "notes", name: "list" });
    expect(() => operationRoute("notes")).toThrow("must be <module>.<name>");
    expect(Object.keys(contractOf([notes]).notes)).toEqual(["list"]);
  });

  it("types the client from the manifest", () => {
    type Client = OperationsClient<[typeof notes]>;
    expectTypeOf<Parameters<Client["notes"]["list"]>[0]>().toEqualTypeOf<{ projectId: string }>();
    expectTypeOf<Awaited<ReturnType<Client["notes"]["list"]>>>().toEqualTypeOf<
      { text: string }[]
    >();
  });

  it("reads the message key of an operation's error, and nothing else", () => {
    const data = { key: "kit.error.forbidden", params: { module: "notes" } };
    expect(operationErrorOf(new ORPCError("FORBIDDEN", { data }))).toEqual(data);
    expect(operationErrorOf(new ORPCError("FORBIDDEN"))).toBeUndefined();
    expect(operationErrorOf(new Error("network"))).toBeUndefined();
  });
});
