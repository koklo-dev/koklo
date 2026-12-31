import { deflateSync } from "node:zlib";
import {
  type KitAgent,
  type KitDraftRequest,
  type KitSpecChange,
  NESTED_AGENT,
  type OperationContext,
  runOperation,
  withAgent,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { finProposedSystem } from "../src/demo/fin-design.ts";
import { FREE_FONTS, freeFontOf } from "../src/domain/fonts.ts";
import { decodePng, logoColorOf } from "../src/domain/logo-color.ts";
import { DRAFT_SCHEMA, type Draft, sourceTexts, systemOfDraft } from "../src/domain/proposal.ts";
import { dismissSystem, proposeSystem } from "../src/operations/propose.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const LEA = "0b1c2d3e-4f50-4617-8899-aabbccddeeff";

/** What the fake model answers: board FinDesignProposition's system, as the JSON object the schema describes. */
const SALON: Draft = {
  colors: [
    { name: "Prune", value: "#4a2545", usage: "Repris du logo du salon" },
    { name: "Rose poudré", value: "#F3D9D6", usage: "Fonds de sélection" },
    { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
    { name: "Or", value: "#C08A3E", usage: "Petits détails" },
    { name: "Encre", value: "#1D1B1F", usage: "Texte" },
  ],
  typography: {
    titles: {
      font: "Fraunces",
      fallback: "Georgia",
      weight: 400,
      phone: 28,
      desktop: 32,
      lineHeight: 1.15,
    },
    text: {
      font: "inter",
      fallback: "system-ui",
      weight: 400,
      phone: 15,
      desktop: 16,
      lineHeight: 1.5,
    },
  },
  components: [
    "Bouton principal",
    "Bouton secondaire",
    "Champ de saisie",
    "Case à cocher",
    "Puce de jour",
    "Bouton d’heure",
    "Barre d’étapes",
    "Carte de prestation",
  ].map((name) => ({
    name,
    role: "r",
    tokens: ["Prune", "Inter", "Nowhere"],
    states: ["pressed"],
  })),
  supports: [
    { id: "phone", priority: "first", width: 390, clientValidates: true },
    { id: "desktop", priority: "then", width: 1440, clientValidates: true },
    { id: "tablet", priority: "excluded", width: 768, clientValidates: true },
  ],
  sample: { title: "Choisissez un créneau", text: "Coupe femme · 45 min · 38 €" },
  why: ["Le prune vient du logo.", "Fraunces donne le ton.", "Téléphone d’abord.", "8 suffisent."],
};

/** A PNG of `side` px of one colour, made the way a browser's canvas writes one (RGBA, filter 0). */
function png(side: number, rgba: [number, number, number, number], typeColour = 6): string {
  const channels = typeColour === 6 ? 4 : 3;
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = (crcTable[(c ^ byte) & 0xff] as number) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, typeColour, 0, 0, 0], 8);
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: side }, () => rgba.slice(0, channels)).flat()),
  ]);
  const raw = Buffer.concat(Array.from({ length: side }, () => row));
  const file = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${file.toString("base64")}`;
}

interface Stored {
  kind: string;
  key: string;
  version: number;
  data: Record<string, unknown>;
}

/** The operations' context over a spec, a logo and the idea and features other modules give, all in memory. */
function contextOf(
  options: {
    system?: Record<string, unknown>;
    supports?: boolean;
    logo?: string;
    actor?: OperationContext["actor"];
    features?: boolean;
  } = {},
) {
  const store: Stored[] = [];
  const history: KitSpecChange[] = [];
  if (options.system)
    store.push({ kind: "design.system", key: "system", version: 1, data: options.system });
  if (options.supports) {
    store.push({ kind: "design.supports", key: "supports", version: 1, data: { supports: [] } });
  }
  const calls: string[] = [];
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: options.actor ?? { kind: "person", userId: LEA },
    can: async () => true,
    t: (key: string) => `t:${key}`,
    people: { names: async () => new Map<string, string>() },
    call: async (operation: string) => {
      calls.push(operation);
      if (operation === "idea.get") {
        return {
          pages: [
            { id: "besoin", contentMd: "Réserver en ligne.", dismissed: false },
            { id: "pour-qui", contentMd: "8 clientes sur 10 sur téléphone.", dismissed: false },
            { id: "concurrence", contentMd: "", dismissed: false },
          ],
        };
      }
      if (operation === "functional.list" && options.features !== false) {
        return {
          version: "0.1.0",
          features: Array.from({ length: 28 }, (_, i) => ({
            id: `F-${String(i + 1).padStart(3, "0")}`,
            title: `Fonctionnalité ${i + 1}`,
            summary: "",
          })),
        };
      }
      throw new Error("not served");
    },
    spec: {
      list: async (kind: string) =>
        store
          .filter((item) => item.kind === kind)
          .map(({ key, version, data }) => ({ key, version, data })),
      evolutions: async () => [],
      versions: async () => [{ number: "0.1.0", current: true, signed: false }],
      write: async (change: KitSpecChange) => {
        history.push(change);
        if (change.op === "create") {
          const key = change.kind === "design.system" ? "system" : "supports";
          store.push({ kind: change.kind, key, version: 1, data: { ...change.data } });
          return { key, version: 1 };
        }
        const at = store.findIndex((item) => item.kind === change.kind && item.key === change.key);
        const item = store[at] as Stored;
        if (item.version !== change.baseVersion) throw new Error("conflict");
        if (change.op === "delete") {
          store.splice(at, 1);
          return { key: item.key, version: item.version + 1 };
        }
        item.data = { ...change.data };
        item.version += 1;
        return { key: item.key, version: item.version };
      },
    },
    db: {
      select: async () =>
        options.logo ? [{ id: "1", projectId: PROJECT, logo: options.logo }] : [],
    },
  } as unknown as OperationContext;
  return { ctx, store, history, calls };
}

/** A fake model (KitAgent) answering with `answer`; it keeps what it was asked. */
function fakeKoklo(answer: unknown = SALON) {
  const asked: KitDraftRequest[] = [];
  const agent: KitAgent = {
    propose: () => Promise.reject(new Error("not a proposal")),
    draft: async (request) => {
      asked.push(request);
      if (answer instanceof Error) throw answer;
      return {
        status: "draft",
        output: answer as Record<string, unknown>,
        depth: "essential",
        notices: [],
      };
    },
  };
  return { agent, asked };
}

/** Runs an operation the way a door does: `prepare` before `run`, on the same context. */
async function perform<Op extends typeof proposeSystem | typeof dismissSystem>(
  operation: Op,
  input: Parameters<Op["input"]["parse"]>[0],
  ctx: OperationContext,
): Promise<ReturnType<Op["output"]["parse"]>> {
  const parsed = operation.input.parse(input);
  const prepared = operation.prepare
    ? await operation.prepare({ input: parsed as never, ctx })
    : undefined;
  return operation.output.parse(
    await operation.run({ input: parsed as never, ctx, prepared }),
  ) as ReturnType<Op["output"]["parse"]>;
}

describe("design.proposeSystem (KO-702)", () => {
  it("writes the system Koklo proposes, state proposed, with its reasons, from the idea, the features and the logo", async () => {
    const { ctx, store, history } = contextOf({ logo: png(4, [74, 37, 69, 255]) });
    const { agent, asked } = fakeKoklo();
    const out = await perform(proposeSystem, { projectId: PROJECT }, withAgent(ctx, agent));
    expect(out.system).toMatchObject({
      revision: 1,
      state: "proposed",
      proposed: { by: "koklo", name: null },
      accepted: null,
      validated: null,
      basis: { logo: true, features: 28 },
      sample: { title: "Choisissez un créneau", text: "Coupe femme · 45 min · 38 €" },
    });
    expect(out.system.colors).toHaveLength(5);
    expect(out.system.colors[0]).toEqual({
      name: "Prune",
      value: "#4A2545",
      usage: "Repris du logo du salon",
    });
    expect([out.system.typography.titles.font, out.system.typography.text.font]).toEqual([
      "Fraunces",
      "Inter",
    ]);
    expect(out.system.components).toHaveLength(8);
    expect(out.system.components[0]?.tokens).toEqual(["Prune", "Inter"]);
    expect(out.system.why).toHaveLength(4);
    expect(out.supportsProposed).toBe(true);
    // Through writeEntity (ctx.spec.write): the system, then the supports, since none were chosen.
    expect(history.map((change) => [change.op, change.kind])).toEqual([
      ["create", "design.system"],
      ["create", "design.supports"],
    ]);
    const supports = store.find((item) => item.kind === "design.supports")?.data.supports;
    expect(supports).toEqual([
      { id: "phone", priority: "first", width: 390, clientValidates: true },
      { id: "desktop", priority: "then", width: 1440, clientValidates: true },
      { id: "tablet", priority: "excluded", width: 768, clientValidates: false },
    ]);
    // What Koklo read, as data: the idea's pages with text, the 28 features, the logo's colour.
    expect(asked[0]).toMatchObject({
      module: "design",
      request: "",
      depth: "essential",
      schema: DRAFT_SCHEMA,
    });
    expect(asked[0]?.sources?.[0]).toContain("Réserver en ligne.");
    expect(asked[0]?.sources?.[1]).toContain("Pour qui");
    expect(
      asked[0]?.sources?.some((text) => text.includes("The 28 features of version 0.1.0")),
    ).toBe(true);
    expect(asked[0]?.sources?.some((text) => text.includes("main colour is #4A2545"))).toBe(true);
    expect(asked[0]?.replaces).toBeUndefined();
    expect(proposeSystem.log?.({ input: {} as never, output: out as never })).toEqual({
      key: "design.log.systemProposed",
      params: {},
    });
  });

  it("replaces the previous proposal with another direction, which stays in the spec's history", async () => {
    const previous = finProposedSystem() as unknown as Record<string, unknown>;
    const { ctx, history, store } = contextOf({ system: previous, supports: true });
    const { agent, asked } = fakeKoklo({
      ...SALON,
      colors: SALON.colors.map((color) => ({ ...color, value: "#2F3437" })),
      why: ["Plus sobre."],
    });
    const out = await perform(
      proposeSystem,
      { projectId: PROJECT, direction: "  plus sobre  " },
      withAgent(ctx, agent),
    );
    expect(asked[0]?.request).toBe("plus sobre");
    expect(asked[0]?.replaces).toContain("Prune #4A2545");
    expect(out.system.why).toEqual(["Plus sobre."]);
    expect(out.supportsProposed).toBe(false);
    // One update of design/system.yaml on top of the version Koklo read: writeEntity keeps the one before in its log.
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      op: "update",
      kind: "design.system",
      key: "system",
      baseVersion: 1,
    });
    expect(store.find((item) => item.kind === "design.system")?.version).toBe(2);
    expect(out.system.basis).toEqual({ logo: false, features: 28 });
  });

  it("fails without writing when Koklo cannot answer, so the previous proposal stays", async () => {
    const previous = finProposedSystem() as unknown as Record<string, unknown>;
    const { ctx, history } = contextOf({ system: previous });
    await expect(perform(proposeSystem, { projectId: PROJECT }, ctx)).rejects.toMatchObject({
      messageKey: "kit.error.agentUnavailable",
    });
    const failing = fakeKoklo(new Error("provider down")).agent;
    await expect(
      perform(proposeSystem, { projectId: PROJECT }, withAgent(ctx, failing)),
    ).rejects.toThrow("provider down");
    const outOfShape = fakeKoklo({ colors: "red" }).agent;
    await expect(
      perform(proposeSystem, { projectId: PROJECT }, withAgent(ctx, outOfShape)),
    ).rejects.toMatchObject({ messageKey: "design.error.proposalInvalid" });
    const paidFont = fakeKoklo({
      ...SALON,
      typography: { ...SALON.typography, titles: { font: "Helvetica Neue" } },
    }).agent;
    await expect(
      perform(proposeSystem, { projectId: PROJECT }, withAgent(ctx, paidFont)),
    ).rejects.toMatchObject({ messageKey: "design.error.proposalInvalid" });
    const refusing: KitAgent = {
      propose: () => Promise.reject(new Error("no")),
      draft: async () => ({ status: "refused", messageKey: "kit.agent.aiKeyRefused" }),
    };
    await expect(
      perform(
        proposeSystem,
        { projectId: PROJECT, direction: "sk-ant-…" },
        withAgent(ctx, refusing),
      ),
    ).rejects.toMatchObject({ messageKey: "kit.agent.aiKeyRefused" });
    expect(history).toEqual([]);
  });

  it("does not replace a system the team accepted", async () => {
    const accepted = { ...finProposedSystem(), state: "accepted" } as unknown as Record<
      string,
      unknown
    >;
    const { ctx, history } = contextOf({ system: accepted });
    await expect(
      perform(proposeSystem, { projectId: PROJECT }, withAgent(ctx, fakeKoklo().agent)),
    ).rejects.toMatchObject({ messageKey: "design.error.notProposed" });
    expect(history).toEqual([]);
  });

  it("takes the system Koklo writes in its conversation, without nesting a model run", async () => {
    const { ctx } = contextOf({ actor: { kind: "agent", userId: LEA, agentId: "koklo" } });
    const out = await perform(
      proposeSystem,
      { projectId: PROJECT, direction: "plus sobre", system: SALON as never },
      // Koklo's own door hands the agent that refuses to nest: it is never asked.
      withAgent(ctx, NESTED_AGENT),
    );
    expect(out.system.proposed?.by).toBe("koklo");
    expect(out.system.colors).toHaveLength(5);
    // Asked without the system, Koklo's door says why.
    await expect(
      perform(proposeSystem, { projectId: PROJECT }, withAgent(contextOf().ctx, NESTED_AGENT)),
    ).rejects.toMatchObject({ messageKey: "kit.error.agentNested" });
    // A person's local agent proposing over MCP signs it with the person's id.
    const local = contextOf({ actor: { kind: "agent", userId: LEA, agentId: "claude-code" } });
    const mine = await perform(
      proposeSystem,
      { projectId: PROJECT, system: SALON as never },
      local.ctx,
    );
    expect(mine.system.proposed?.by).toBe(LEA);
  });

  it("refuses a caller's system with a colour that is not #rrggbb", () => {
    expect(() =>
      proposeSystem.input.parse({
        projectId: PROJECT,
        system: { ...SALON, colors: [{ name: "Rouge", value: "red" }, SALON.colors[0]] },
      }),
    ).toThrow();
  });
});

describe("design.dismissSystem (KO-702)", () => {
  it("removes the proposed system through writeEntity", async () => {
    const { ctx, history, store } = contextOf({ system: finProposedSystem() as never });
    await expect(perform(dismissSystem, { projectId: PROJECT }, ctx)).resolves.toEqual({
      dismissed: true,
    });
    expect(history).toEqual([
      { op: "delete", kind: "design.system", key: "system", baseVersion: 1 },
    ]);
    expect(store).toEqual([]);
    expect(dismissSystem.log?.({ input: {} as never, output: { dismissed: true } })).toEqual({
      key: "design.log.systemDismissed",
      params: {},
    });
  });

  it("refuses without a system, and for one the team accepted", async () => {
    await expect(
      runOperation(dismissSystem, { projectId: PROJECT }, contextOf().ctx),
    ).rejects.toMatchObject({ code: "NOT_FOUND", messageKey: "design.error.noSystem" });
    const accepted = { ...finProposedSystem(), state: "accepted" } as never;
    await expect(
      runOperation(dismissSystem, { projectId: PROJECT }, contextOf({ system: accepted }).ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.notProposed" });
  });
});

describe("the rules of a proposal (KO-702)", () => {
  const facts = {
    depth: "essential" as const,
    by: "koklo",
    at: "2027-02-03T09:12:00.000Z",
    basis: { logo: true, features: 28 },
  };

  it("cuts what L'essentiel does not keep, in code, whatever was written", () => {
    const many = {
      ...SALON,
      colors: Array.from({ length: 9 }, (_, i) => ({ name: `C${i}`, value: "#112233", usage: "" })),
      components: Array.from({ length: 12 }, (_, i) => ({ name: `K${i}` })),
      why: Array.from({ length: 7 }, (_, i) => `R${i}`),
    };
    const essential = systemOfDraft(many, facts);
    if (!essential.ok) throw new Error(essential.reason);
    expect([
      essential.system.colors.length,
      essential.system.components.length,
      essential.system.why.length,
    ]).toEqual([5, 8, 4]);
    const complete = systemOfDraft(many, { ...facts, depth: "complete" });
    if (!complete.ok) throw new Error(complete.reason);
    expect([
      complete.system.colors.length,
      complete.system.components.length,
      complete.system.why.length,
    ]).toEqual([9, 12, 6]);
  });

  it("keeps texts on one line and to the spec's lengths, sizes and weights in range", () => {
    const result = systemOfDraft(
      {
        ...SALON,
        colors: [
          { name: "Prune\nfoncé", value: "#4A2545", usage: "x".repeat(500) },
          { name: "Prune foncé", value: "#000000" },
          { name: "Encre", value: "#1D1B1F" },
        ],
        typography: {
          titles: { font: "fraunces", weight: 1234, phone: 2, desktop: 999, lineHeight: 9 },
          text: { font: "Inter" },
        },
      },
      facts,
    );
    if (!result.ok) throw new Error(result.reason);
    expect(result.system.colors.map((color) => color.name)).toEqual(["Prune foncé", "Encre"]);
    expect(result.system.colors[0]?.usage).toHaveLength(200);
    expect(result.system.typography.titles).toEqual({
      font: "Fraunces",
      fallback: "Georgia",
      weight: 900,
      sizes: { phone: 8, desktop: 200 },
      lineHeight: 3,
    });
    expect(result.system.typography.text.sizes).toEqual({ phone: 15, desktop: 16 });
  });

  it("refuses fewer than two colours and a font that is not free", () => {
    expect(
      systemOfDraft({ ...SALON, colors: [SALON.colors[0] as Draft["colors"][number]] }, facts),
    ).toMatchObject({
      ok: false,
    });
    expect(
      systemOfDraft(
        { ...SALON, typography: { ...SALON.typography, text: { font: "Proxima Nova" } } },
        facts,
      ),
    ).toEqual({
      ok: false,
      reason: 'the font "Proxima Nova" is not a free font Koklo may propose',
    });
    expect(freeFontOf("  source   serif 4 ")?.name).toBe("Source Serif 4");
    expect(new Set(FREE_FONTS.map((font) => font.name)).size).toBe(FREE_FONTS.length);
  });

  it("says what Koklo reads, and when there is no logo or no feature", () => {
    const texts = sourceTexts({
      pages: [],
      version: "0.1.0",
      features: [],
      logoColor: null,
      supports: [],
    });
    expect(texts).toEqual([
      "No feature is written for version 0.1.0 yet.",
      "The client gave no logo: propose from the idea alone.",
    ]);
  });
});

describe("the logo's main colour (KO-702)", () => {
  it("reads the colour of a PNG the screen made, and of a truecolour one", async () => {
    expect(await logoColorOf(png(8, [74, 37, 69, 255]))).toBe("#4A2545");
    expect(await logoColorOf(png(8, [192, 138, 62, 255], 2))).toBe("#C08A3E");
  });

  it("leaves out transparent pixels and white backgrounds, and keeps a dark logo's grey", async () => {
    expect(await logoColorOf(png(4, [74, 37, 69, 0]))).toBeNull();
    expect(await logoColorOf(png(4, [255, 255, 255, 255]))).toBeNull();
    expect(await logoColorOf(png(4, [29, 27, 31, 255]))).toBe("#1D1B1F");
  });

  it("gives no colour for what it does not read", async () => {
    expect(await logoColorOf(null)).toBeNull();
    expect(await logoColorOf("data:image/jpeg;base64,/9j/4AAQ")).toBeNull();
    expect(await logoColorOf("data:image/png;base64,iVBORw0KGgo=")).toBeNull();
    expect(await decodePng(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
