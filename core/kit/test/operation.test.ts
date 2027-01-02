import { describe, expect, expectTypeOf, it } from "vitest";
import {
  type AnyOperation,
  defineModule,
  defineOperation,
  Forbidden,
  Invalid,
  isHumanOnly,
  type OperationContext,
  type OperationInput,
  type OperationOutput,
  refuseHumanOnly,
  runOperation,
  z,
} from "../src/index.ts";
import { fakeContext } from "./helpers.ts";

const Note = z.object({ id: z.string(), text: z.string(), pinned: z.boolean() });

const addNote = defineOperation({
  id: "notes.add",
  summary: "Adds a note to the project.",
  permission: "notes.write",
  input: z.object({ text: z.string().min(1), pinned: z.boolean().default(false) }),
  output: Note,
  effect: "write",
  async run({ input, ctx }) {
    expectTypeOf(input).toEqualTypeOf<{ text: string; pinned: boolean }>();
    expectTypeOf(ctx).toEqualTypeOf<OperationContext>();
    await ctx.emit("notes.added", { text: input.text });
    return { id: `note-${ctx.organizationId}`, ...input };
  },
});

describe("defineOperation", () => {
  it("keeps the literal id, the effect and the schemas", () => {
    expectTypeOf(addNote.id).toEqualTypeOf<"notes.add">();
    expectTypeOf<OperationInput<typeof addNote>>().toEqualTypeOf<{
      text: string;
      pinned?: boolean | undefined;
    }>();
    expectTypeOf<OperationOutput<typeof addNote>>().toEqualTypeOf<z.output<typeof Note>>();
    expectTypeOf(addNote).toExtend<AnyOperation>();
    expect(addNote.kind).toBe("operation");
    expect(addNote.effect).toBe("write");
    expect(Object.isFrozen(addNote)).toBe(true);
  });

  it("accepts only the three effects", () => {
    defineOperation({
      id: "notes.erase",
      summary: "Erases every note.",
      permission: "notes.erase",
      input: z.object({}),
      output: z.void(),
      // @ts-expect-error: an effect is read, write or irreversible
      effect: "delete",
      run: () => Promise.resolve(),
    });
  });

  it("keeps operation types inside a module", () => {
    const notes = defineModule({
      id: "notes",
      name: "Notes",
      color: "#22c55e",
      spaces: ["product"],
      permissions: ["notes.read", "notes.write"],
      operations: [addNote],
    });
    expectTypeOf(notes.id).toEqualTypeOf<"notes">();
    expectTypeOf(notes.operations[0]).toEqualTypeOf<typeof addNote>();
    expect(notes.kind).toBe("module");
  });
});

describe("runOperation", () => {
  it("parses the input, runs and parses the output", async () => {
    const emitted: unknown[] = [];
    const ctx = fakeContext({
      emit: (event, payload) => {
        emitted.push([event, payload]);
        return Promise.resolve();
      },
    });
    const note = await runOperation(addNote, { text: "Call Marie" }, ctx);
    expectTypeOf(note).toEqualTypeOf<z.output<typeof Note>>();
    expect(note).toEqual({ id: "note-org-1", text: "Call Marie", pinned: false });
    expect(emitted).toEqual([["notes.added", { text: "Call Marie" }]]);
  });

  it("turns malformed input into Invalid with a message key", async () => {
    const error = await runOperation(addNote, { text: "" }, fakeContext()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Invalid);
    expect(error).toMatchObject({ code: "INVALID", messageKey: "kit.error.invalidInput" });
    expect((error as Error).message).toMatch(/^Invalid input for notes\.add: /);
    expect((error as Error).cause).toBeInstanceOf(z.ZodError);
  });

  it("refuses an output that breaks the schema", async () => {
    const broken = defineOperation({
      id: "notes.broken",
      summary: "Returns a wrong note.",
      permission: "notes.read",
      input: z.object({}),
      output: Note,
      effect: "read",
      run: () => Promise.resolve({ id: "1", text: "x", pinned: "yes" as unknown as boolean }),
    });
    await expect(runOperation(broken, {}, fakeContext())).rejects.toBeInstanceOf(z.ZodError);
  });
});

describe("human-only operations (KO-911)", () => {
  const sign = defineOperation({
    id: "notes.sign",
    summary: "Signs the notes.",
    permission: "notes.write",
    input: z.object({}),
    output: z.object({}),
    effect: "irreversible",
    humanOnly: true,
    run: async () => ({}),
  });

  it("refuses an agent, whatever its person, and lets a person, an app and the platform go on", () => {
    expect(isHumanOnly(sign)).toBe(true);
    expect(isHumanOnly(addNote)).toBe(false);
    expect(() => refuseHumanOnly(sign, { kind: "agent", userId: "awa", agentId: "t1" })).toThrow(
      expect.objectContaining({ messageKey: "kit.error.humanOnly" }),
    );
    expect(() => refuseHumanOnly(sign, { kind: "agent", userId: "awa", agentId: "t1" })).toThrow(
      Forbidden,
    );
    expect(() => refuseHumanOnly(sign, { kind: "person", userId: "awa" })).not.toThrow();
    expect(() => refuseHumanOnly(sign, { kind: "app", userId: "awa", appId: "a" })).not.toThrow();
    expect(() => refuseHumanOnly(sign, { kind: "system" })).not.toThrow();
    expect(() =>
      refuseHumanOnly(addNote, { kind: "agent", userId: "awa", agentId: "t1" }),
    ).not.toThrow();
  });
});
