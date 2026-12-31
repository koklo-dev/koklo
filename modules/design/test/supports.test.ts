import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { SUPPORTS_KIND, type Support, supportsAfter } from "../src/domain/spec.ts";
import { getSupports } from "../src/operations/read.ts";
import { setSupports } from "../src/operations/supports.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

/** Board FinDesignSupports: phone first, desktop then, the tablet not for the version. */
const BOARD: Support[] = [
  { id: "phone", priority: "first", width: 390, clientValidates: true },
  { id: "desktop", priority: "then", width: 1440, clientValidates: true },
  { id: "tablet", priority: "excluded", width: 768, clientValidates: false },
];

/** The operations' context over `design/supports.yaml` kept in memory, with the writes it receives. */
function contextOf(
  supports?: Support[],
  permissions = ["design.read", "design.write", "team.members"],
  design?: "frozen",
) {
  let file = supports ? { key: "supports", version: 1, data: { supports } } : undefined;
  const writes: Record<string, unknown>[] = [];
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: "awa" },
    can: async (permission: string) => permissions.includes(permission),
    spec: {
      list: async (kind: string) => (kind === SUPPORTS_KIND && file ? [file] : []),
      versions: async () => [
        {
          number: "0.1.0",
          current: true,
          signed: false,
          deliverables: design ? { design } : {},
        },
      ],
      write: async (change: Record<string, unknown>) => {
        writes.push(change);
        file = {
          key: "supports",
          version: (file?.version ?? 0) + 1,
          data: change.data as { supports: Support[] },
        };
      },
    },
  } as unknown as OperationContext;
  return { ctx, writes };
}

describe("the supports once the team sets one (KO-706)", () => {
  it("keeps the others, and puts the one that was first next when another comes first", () => {
    const after = supportsAfter(BOARD, [
      { id: "desktop", priority: "first", clientValidates: true },
    ]);
    expect(after?.map((support) => [support.id, support.priority])).toEqual([
      ["desktop", "first"],
      ["phone", "then"],
      ["tablet", "excluded"],
    ]);
  });

  it("brings the tablet in next, at its width", () => {
    const after = supportsAfter(BOARD, [{ id: "tablet", priority: "then", clientValidates: true }]);
    expect(after?.find((support) => support.id === "tablet")).toEqual({
      id: "tablet",
      priority: "then",
      width: 768,
      clientValidates: true,
    });
  });

  it("makes the first kept support first when the first one is left out, and nobody validates on it", () => {
    const after = supportsAfter(BOARD, [
      { id: "phone", priority: "excluded", clientValidates: true },
    ]);
    expect(after).toEqual([
      { id: "desktop", priority: "first", width: 1440, clientValidates: true },
      { id: "phone", priority: "excluded", width: 390, clientValidates: false },
      { id: "tablet", priority: "excluded", width: 768, clientValidates: false },
    ]);
  });

  it("keeps one first when two are named first, and gives a new support its usual width", () => {
    const after = supportsAfter(
      [],
      [
        { id: "desktop", priority: "first", clientValidates: true },
        { id: "phone", priority: "first", clientValidates: true, width: 400 },
      ],
    );
    expect(after).toEqual([
      { id: "phone", priority: "first", width: 400, clientValidates: true },
      { id: "desktop", priority: "then", width: 1440, clientValidates: true },
    ]);
  });

  it("refuses to leave no support kept", () => {
    expect(
      supportsAfter(BOARD, [
        { id: "phone", priority: "excluded", clientValidates: false },
        { id: "desktop", priority: "excluded", clientValidates: false },
      ]),
    ).toBeUndefined();
  });
});

describe("design.setSupports (KO-706)", () => {
  it("writes design/supports.yaml, which design.supports gives back in order", async () => {
    const { ctx, writes } = contextOf(BOARD);
    const out = await runOperation(
      setSupports,
      {
        projectId: PROJECT,
        supports: [{ id: "tablet", priority: "then", clientValidates: false }],
      },
      ctx,
    );
    expect(out.supports.map((support) => support.id)).toEqual(["phone", "desktop", "tablet"]);
    expect(writes).toEqual([
      expect.objectContaining({
        op: "update",
        kind: SUPPORTS_KIND,
        key: "supports",
        baseVersion: 1,
      }),
    ]);
    const read = await runOperation(getSupports, { projectId: PROJECT }, ctx);
    expect(read.supports.find((support) => support.id === "tablet")?.priority).toBe("then");
  });

  it("creates the file when none is chosen yet", async () => {
    const { ctx, writes } = contextOf();
    await runOperation(
      setSupports,
      { projectId: PROJECT, supports: [{ id: "phone", priority: "first", clientValidates: true }] },
      ctx,
    );
    expect(writes).toEqual([
      {
        op: "create",
        kind: SUPPORTS_KIND,
        data: { supports: [{ id: "phone", priority: "first", width: 390, clientValidates: true }] },
      },
    ]);
  });

  it("refuses a change that keeps no support, or changes nothing, and writes nothing", async () => {
    const { ctx, writes } = contextOf([BOARD[0] as Support]);
    await expect(
      runOperation(
        setSupports,
        {
          projectId: PROJECT,
          supports: [{ id: "phone", priority: "excluded", clientValidates: false }],
        },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.supportsNoneKept" });
    await expect(
      runOperation(
        setSupports,
        {
          projectId: PROJECT,
          supports: [{ id: "phone", priority: "first", clientValidates: true }],
        },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.supportsUnchanged" });
    expect(writes).toEqual([]);
  });

  it("is the agency's: the client side may not set the supports", async () => {
    const { ctx } = contextOf(BOARD, ["design.read", "design.write"]);
    await expect(
      runOperation(
        setSupports,
        {
          projectId: PROJECT,
          supports: [{ id: "tablet", priority: "then", clientValidates: false }],
        },
        ctx,
      ),
    ).rejects.toThrow();
  });
});

describe("the supports once the Design is frozen (KO-711)", () => {
  it("are read without edit, and setting one is refused", async () => {
    const { ctx, writes } = contextOf(BOARD, undefined, "frozen");
    expect((await runOperation(getSupports, { projectId: PROJECT }, ctx)).canWrite).toBe(false);
    await expect(
      runOperation(
        setSupports,
        {
          projectId: PROJECT,
          supports: [{ id: "tablet", priority: "then", clientValidates: true }],
        },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.frozen", params: { version: "0.1.0" } });
    expect(writes).toEqual([]);
  });
});
