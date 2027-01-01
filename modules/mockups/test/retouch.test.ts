import {
  type KitAgent,
  type KitDraftRequest,
  type KitSpecChange,
  type OperationContext,
  parseOperationInput,
  runOperation,
  runParsedOperation,
  withAgent,
} from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { S05_DESKTOP, S05_PHONE } from "../src/demo/fin-mockups.ts";
import { componentStyle, elementIn, retouchData, retouchDocument } from "../src/domain/retouch.ts";
import { sanitizeDocument } from "../src/domain/sanitize.ts";
import { reportDrawing, startDrawing } from "../src/operations/drawings.ts";
import { askRetouch, retouchMockup } from "../src/operations/retouch.ts";
import { FIN_SCREENS, FIN_SUPPORTS, S05_BRIEF } from "./fin.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const AWA = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";
const AWA_AGENT = "0f8e1c2d-3b4a-4c5d-8e6f-7a8b9c0d1e2f";

const COLORS = [
  { name: "Prune", value: "#4A2545", usage: "Boutons" },
  { name: "Crème", value: "#FBF6F1", usage: "Fond" },
  { name: "Encre", value: "#1D1B1F", usage: "Texte" },
];

const SYSTEM = {
  system: {
    colors: COLORS,
    typography: {
      titles: { font: "Fraunces", fallback: "Georgia" },
      text: { font: "Inter", fallback: "system-ui" },
    },
    components: [
      { name: "Bouton principal", role: "L’action", look: null },
      {
        name: "Bouton secondaire",
        role: "Une autre action",
        look: {
          fill: "Crème",
          text: { color: "Prune", size: 16, weight: 600 },
          radius: 12,
          height: 48,
          padding: 20,
        },
      },
    ],
  },
};

describe("a retouch by hand, in a document (KO-807)", () => {
  it("replaces the button's text and keeps the rest of the page", () => {
    const out = retouchDocument(S05_PHONE, "cta", { text: "Payer l’acompte" });
    expect(out.kind).toBe("changed");
    const html = out.kind === "changed" ? out.html : "";
    expect(elementIn(html, "cta")).toEqual({
      text: "Payer l’acompte",
      component: "Bouton principal",
    });
    expect(html).toContain("Vos coordonnées");
    expect(html).toContain('data-goto="S-06"');
    // The sanitizer keeps it whole.
    const clean = sanitizeDocument(html);
    expect(clean.ok && clean.removed).toEqual([]);
  });

  it("says when the element is missing, holds several texts, or nothing changes", () => {
    expect(retouchDocument(S05_PHONE, "nope", { text: "x" }).kind).toBe("missing");
    // A field holds its label and its value.
    expect(retouchDocument(S05_PHONE, "field-name", { text: "x" }).kind).toBe("noText");
    expect(retouchDocument(S05_PHONE, "cta", { text: "Continuer vers le paiement" }).kind).toBe(
      "same",
    );
    // The SMS reminder's text sits beside its check box's svg: one text.
    const reminder = retouchDocument(S05_PHONE, "sms-reminder", { text: "Rappel par SMS" });
    expect(reminder.kind).toBe("changed");
    if (reminder.kind === "changed") expect(reminder.html).toContain("<svg");
  });

  it("writes an input's value, and its placeholder when it has only one", () => {
    const page = '<body><input data-k="a" value="06"><input data-k="b" placeholder="Nom"></body>';
    const a = retouchDocument(page, "a", { text: "07" });
    expect(a.kind === "changed" && a.html).toContain('value="07"');
    const b = retouchDocument(page, "b", { text: "Prénom" });
    expect(b.kind === "changed" && b.html).toContain('placeholder="Prénom"');
  });

  it("gives a component its name and look, and sets the margin above inline", () => {
    const style = componentStyle(SYSTEM.system.components[1]?.look, COLORS);
    expect(style).toEqual([
      ["background", "#FBF6F1"],
      ["color", "#4A2545"],
      ["font-size", "16px"],
      ["font-weight", "600"],
      ["border-radius", "12px"],
      ["min-height", "48px"],
      ["padding-inline", "20px"],
    ]);
    const out = retouchDocument(S05_PHONE, "cta", {
      component: { name: "Bouton secondaire", style },
      marginAbove: 32,
    });
    const html = out.kind === "changed" ? out.html : "";
    expect(html).toContain('data-component="Bouton secondaire"');
    expect(html).toMatch(/style="background: #FBF6F1;.*padding-inline: 20px; margin-top: 32px"/);
    // A margin set again replaces the one before; a component taken away drops its name.
    const again = retouchDocument(html, "cta", { marginAbove: 8, component: null });
    const next = again.kind === "changed" ? again.html : "";
    expect(next).not.toContain("margin-top: 32px");
    expect(next).toContain("margin-top: 8px");
    expect(next).not.toContain("data-component");
    expect(componentStyle(null, COLORS)).toEqual([]);
  });

  it("hands Koklo the current documents and the element as data", () => {
    const data = retouchData({ revision: 2, documents: { phone: "<p>x</p>" }, element: "cta" });
    expect(data).toContain("version 2");
    expect(data).toContain('data-k="cta"');
    expect(data).toContain("## phone\n<p>x</p>");
  });
});

type Row = Record<string, unknown> & { id: string };

/** S-05 drawn on phone and desktop (version 2, board FinMaquettes), the Design answering; `state` is the screen's. */
function contextOf(
  options: { state?: string; drawn?: boolean; answers?: unknown[]; actor?: "awa" | "client" } = {},
) {
  const rows: Row[] = [];
  const spec: { kind: string; key: string; version: number; data: Record<string, unknown> }[] =
    options.drawn === false
      ? []
      : [
          {
            kind: "mockups.mockup",
            key: "S-05",
            version: 2,
            data: {
              screen: "S-05",
              revision: 2,
              supports: ["phone", "desktop"],
              drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
              at: "2027-02-05T10:00:00.000Z",
            },
          },
          {
            kind: "mockups.document",
            key: "S-05/phone",
            version: 1,
            data: { screen: "S-05", support: "phone", html: S05_PHONE },
          },
          {
            kind: "mockups.document",
            key: "S-05/desktop",
            version: 1,
            data: { screen: "S-05", support: "desktop", html: S05_DESKTOP },
          },
        ];
  const emit = vi.fn(async () => undefined);
  const matches = (row: Row, where: Record<string, unknown> = {}) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  const answers = [...(options.answers ?? [])];
  const requests: KitDraftRequest[] = [];
  const draft = vi.fn(async (request: KitDraftRequest) => {
    requests.push(request);
    return {
      status: "draft" as const,
      output: answers.shift() as Record<string, unknown>,
      depth: "essential" as const,
      notices: [],
    };
  });
  let ctx: OperationContext;
  const call = vi.fn(async (operation: string, input: Record<string, unknown>) => {
    switch (operation) {
      case "design.screens":
        return { list: { state: "accepted" }, version: "0.1.0", screens: FIN_SCREENS };
      case "design.supports":
        return { supports: FIN_SUPPORTS };
      case "design.brief":
        return {
          ...S05_BRIEF,
          screen: { id: "S-05", title: "Vos coordonnées", purpose: "", journey: null },
          system: { state: "validated" },
          components: [],
          data: { from: "screen", fields: [] },
          notes: [],
          supports: [
            { id: "phone", width: 390 },
            { id: "desktop", width: 1440 },
          ],
        };
      case "design.system":
        return SYSTEM;
      case "design.markScreenDrawn":
        return { previous: options.state ?? "to_review", state: "to_review", changed: true };
      case "functional.get":
        return {
          feature: {
            title: "Coordonnées",
            criteria: [1, 2, 3, 4].map(String).map((text) => ({ text })),
          },
        };
      case "mockups.screens":
        return { journeys: [] };
      case "agents.listTokens":
        return [{ id: AWA_AGENT, name: "Claude Code · poste de Léa", revokedAt: null }];
      case "mockups.startDrawing":
        return runOperation(startDrawing, input as never, ctx);
      case "mockups.reportDrawing":
        return runOperation(reportDrawing, input as never, ctx);
      default:
        throw new Error(`Unexpected ${operation}`);
    }
  });
  let next = 0;
  const base = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: AWA },
    can: async (permission: string) => permission !== "team.members" || options.actor !== "client",
    locale: "fr-FR",
    call,
    emit,
    t: (key: string) => key,
    people: { names: async () => new Map([[AWA, "Awa Diallo"]]) },
    spec: {
      list: async (kind: string) => spec.filter((item) => item.kind === kind),
      write: async (change: KitSpecChange) => {
        if (change.op === "create") {
          const key =
            change.kind === "mockups.document"
              ? `${change.data.screen}/${change.data.support}`
              : String(change.data.screen);
          spec.push({ kind: change.kind, key, version: 1, data: { ...change.data } });
          return { key, version: 1 };
        }
        if (change.op !== "update") throw new Error("no delete here");
        const item = spec.find((entry) => entry.kind === change.kind && entry.key === change.key);
        if (!item) throw new Error("missing");
        item.data = { ...change.data };
        item.version += 1;
        return { key: item.key, version: item.version };
      },
    },
    db: {
      select: async (_table: unknown, query: { where?: Record<string, unknown> } = {}) =>
        rows.filter((row) => matches(row, query.where)).map((row) => ({ ...row })),
      insert: async (_table: unknown, values: Record<string, unknown>) => {
        next += 1;
        const row = { id: `00000000-0000-4000-8000-00000000000${next}`, endedAt: null, ...values };
        rows.push(row);
        return { ...row };
      },
      update: async (
        _table: unknown,
        where: Record<string, unknown>,
        changes: Record<string, unknown>,
      ) =>
        rows
          .filter((row) => matches(row, where))
          .map((row) => {
            Object.assign(row, changes);
            return { ...row };
          }),
    },
  } as unknown as OperationContext;
  const agent: KitAgent = { propose: async () => ({}) as never, draft };
  ctx = withAgent(base, agent);
  return { ctx, rows, spec, call, emit, requests };
}

const retouch = (ctx: OperationContext, input: Record<string, unknown>) =>
  runOperation(
    retouchMockup,
    { projectId: PROJECT, screenId: "S-05", element: "cta", ...input },
    ctx,
  );

const htmlOf = (spec: ReturnType<typeof contextOf>["spec"], support: string): string =>
  String(spec.find((item) => item.key === `S-05/${support}`)?.data.html ?? "");

describe("mockups.retouch (KO-807)", () => {
  it("saves version 3 with the new text on phone and desktop, retouched by Awa, checked again", async () => {
    const { ctx, spec, call, emit } = contextOf();
    const out = await retouch(ctx, { text: "Payer l’acompte", revision: 2 });
    expect(out).toMatchObject({
      screen: "S-05",
      revision: 3,
      changed: ["phone", "desktop"],
      holding: ["phone", "desktop"],
      previousState: "to_review",
    });
    expect(out.check.lines.length).toBeGreaterThan(0);
    expect(elementIn(htmlOf(spec, "phone"), "cta")?.text).toBe("Payer l’acompte");
    expect(elementIn(htmlOf(spec, "desktop"), "cta")?.text).toBe("Payer l’acompte");
    const yaml = spec.find((item) => item.kind === "mockups.mockup")?.data;
    expect(yaml).toMatchObject({
      revision: 3,
      supports: ["phone", "desktop"],
      drawnBy: { kind: "person", name: "Awa Diallo" },
      pushedBy: AWA,
    });
    expect(call).toHaveBeenCalledWith("design.markScreenDrawn", {
      projectId: PROJECT,
      screenId: "S-05",
    });
    expect(emit).toHaveBeenCalledWith(
      "mockups.revised",
      expect.objectContaining({ revision: 3, drawnBy: "person" }),
    );
  });

  it("changes only the support that holds the element, and sets a margin on one support", async () => {
    const reminder = contextOf();
    const out = await retouch(reminder.ctx, { element: "sms-reminder", text: "Rappel la veille" });
    expect(out).toMatchObject({ changed: ["phone"], holding: ["phone"] });
    // The desktop keeps its document, untouched.
    expect(htmlOf(reminder.spec, "desktop")).toBe(S05_DESKTOP);

    const margin = contextOf();
    const moved = await retouch(margin.ctx, { marginAbove: 32, support: "phone" });
    expect(moved.changed).toEqual(["phone"]);
    expect(htmlOf(margin.spec, "phone")).toContain("margin-top: 32px");
  });

  it("gives the element a component of the charte, with its look", async () => {
    const { ctx, spec } = contextOf();
    await retouch(ctx, { component: "bouton secondaire" });
    const html = htmlOf(spec, "phone");
    expect(html).toContain('data-component="Bouton secondaire"');
    expect(html).toContain("background: #FBF6F1");
  });

  it("sends a screen Marie validated back to review", async () => {
    const { ctx } = contextOf({ state: "validated" });
    const out = await retouch(ctx, { text: "Payer" });
    expect(out.previousState).toBe("validated");
  });

  it("refuses an old revision, a missing element, nothing new, an unknown component, a nested text, the client", async () => {
    const { ctx } = contextOf();
    await expect(retouch(ctx, { text: "x", revision: 1 })).rejects.toMatchObject({
      messageKey: "mockups.error.revisionChanged",
    });
    await expect(retouch(ctx, { element: "nope", text: "x" })).rejects.toMatchObject({
      messageKey: "mockups.error.noElement",
    });
    await expect(retouch(ctx, { text: "Continuer vers le paiement" })).rejects.toMatchObject({
      messageKey: "mockups.error.nothingChanged",
    });
    await expect(retouch(ctx, { component: "Carte" })).rejects.toMatchObject({
      messageKey: "mockups.error.noComponent",
    });
    await expect(retouch(ctx, { element: "field-name", text: "x" })).rejects.toMatchObject({
      messageKey: "mockups.error.noText",
    });
    await expect(retouch(ctx, {})).rejects.toMatchObject({ messageKey: "kit.error.invalidInput" });
    const client = contextOf({ actor: "client" });
    await expect(retouch(client.ctx, { text: "x" })).rejects.toMatchObject({
      messageKey: "mockups.error.teamOnly",
    });
    const none = contextOf({ drawn: false });
    await expect(retouch(none.ctx, { text: "x" })).rejects.toMatchObject({
      messageKey: "mockups.error.notDrawn",
    });
  });
});

/** The operation as the doors run a write: `prepare` outside the transaction, then `run`. */
async function ask(ctx: OperationContext, input: Record<string, unknown>) {
  const parsed = await parseOperationInput(askRetouch, {
    projectId: PROJECT,
    screenId: "S-05",
    request: "Sur téléphone, le bouton reste visible en bas.",
    element: "cta",
    ...input,
  } as Parameters<typeof parseOperationInput<typeof askRetouch>>[1]);
  const prepared = await askRetouch.prepare?.({ input: parsed, ctx });
  return runParsedOperation(askRetouch, parsed, ctx, prepared);
}

describe("mockups.askRetouch (KO-807)", () => {
  it("opens a drawing session for Awa's local agent with the request, from version 2", async () => {
    const { ctx, rows } = contextOf();
    const out = await ask(ctx, { drawer: "agent", tokenId: AWA_AGENT });
    expect(out.drawer).toBe("agent");
    expect(out.drawn).toBeNull();
    expect(out.drawing).toMatchObject({
      screen: "S-05",
      drawer: "agent",
      state: "running",
      token: { id: AWA_AGENT, name: "Claude Code · poste de Léa" },
      retouch: {
        request: "Sur téléphone, le bouton reste visible en bas.",
        element: "cta",
        revision: 2,
      },
    });
    expect(rows[0]).toMatchObject({ request: expect.any(String), fromRevision: 2 });
  });

  it("has Koklo draw version 3 from the current one, with the request", async () => {
    const retouched = S05_PHONE.replace("margin-top: 24px", "margin-top: 24px; position: sticky");
    const { ctx, rows, spec, requests } = contextOf({
      answers: [
        {
          documents: { phone: retouched, desktop: S05_DESKTOP },
          summary: "Le bouton reste en bas.",
        },
      ],
    });
    const out = await ask(ctx, { drawer: "koklo" });
    expect(out.drawer).toBe("koklo");
    expect(out.drawn).toMatchObject({ revision: 3, drawnBy: { kind: "koklo", name: "Koklo" } });
    expect(requests[0]?.request).toBe("Sur téléphone, le bouton reste visible en bas.");
    expect(requests[0]?.replaces).toContain("version 2");
    expect(requests[0]?.replaces).toContain('data-k="cta"');
    expect(rows[0]).toMatchObject({ drawer: "koklo", state: "pushed", fromRevision: 2 });
    const steps = rows[0]?.steps as { label: string }[];
    expect(steps.some((step) => step.label.startsWith("Retouche la version 2"))).toBe(true);
    expect(htmlOf(spec, "phone")).toContain("position: sticky");
  });

  it("refuses a screen not drawn, and a local agent without its token", async () => {
    const none = contextOf({ drawn: false });
    await expect(ask(none.ctx, { drawer: "koklo" })).rejects.toMatchObject({
      messageKey: "mockups.error.notDrawn",
    });
    const { ctx } = contextOf();
    await expect(ask(ctx, { drawer: "agent" })).rejects.toMatchObject({
      messageKey: "kit.error.invalidInput",
    });
  });
});
