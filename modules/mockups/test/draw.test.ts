import {
  Invalid,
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
import { drawInstructions } from "../src/agent/instructions.ts";
import { S05_PHONE } from "../src/demo/fin-mockups.ts";
import {
  drawingOf,
  drawSchemaOf,
  drawSources,
  fixableFindings,
  retryData,
} from "../src/domain/draw.ts";
import { drawMockup } from "../src/operations/draw.ts";
import { reportDrawing, startDrawing } from "../src/operations/drawings.ts";
import { FIN_JOURNEYS, FIN_SCREENS, FIN_SUPPORTS } from "./fin.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const AWA = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";

/** Board FinMaquettesADessiner's S-06 as `design.brief` gives it: two features, no text or state listed. */
const S06_BRIEF = {
  screen: {
    id: "S-06",
    title: "Paiement de l’acompte",
    purpose: "L’acompte de 10 €, par Stripe.",
    journey: { id: "P-resa", title: "Réserver" },
  },
  system: { state: "validated" },
  components: [{ name: "Bouton principal", role: "L’action de l’écran" }],
  texts: ["Payer 10 €"],
  states: [],
  data: { from: "screen", fields: [] },
  features: [
    { id: "F-016", title: "Acompte en ligne", criteria: 2 },
    { id: "F-011", title: "Annulation gratuite", criteria: 1 },
  ],
  notes: [],
  supports: [
    { id: "phone", priority: "first", width: 390, clientValidates: true },
    { id: "desktop", priority: "then", width: 1440, clientValidates: true },
  ],
};

const typeface = (font: string, fallback: string) => ({
  font,
  fallback,
  weight: 400,
  sizes: { phone: 15, desktop: 16 },
  lineHeight: 1.5,
});

const S06_SYSTEM = {
  system: {
    colors: [
      { name: "Prune", value: "#4A2545", usage: "Boutons" },
      { name: "Rose poudré", value: "#F3D9D6", usage: "Fonds" },
      { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
      { name: "Or", value: "#C08A3E", usage: "Détails" },
      { name: "Encre", value: "#1D1B1F", usage: "Texte" },
    ],
    typography: { titles: typeface("Fraunces", "Georgia"), text: typeface("Inter", "system-ui") },
  },
};

const CRITERIA: Record<string, string[]> = {
  "F-016": ["Un acompte de 10 € est demandé par carte.", "Le reste se règle au salon."],
  "F-011": ["L’annulation est gratuite jusqu’à 24 h avant."],
};

/** A page of the salon's charte marking the given criteria, with the sheet's text. */
const page = (width: number, criteria: string[], color = "var(--prune)") => `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=${width}"><style>
:root { --prune: #4a2545; --creme: #fbf6f1; --encre: #1d1b1f; --font-texte: "Inter", system-ui, sans-serif; }
body { margin: 0; background: var(--creme); color: var(--encre); font-family: var(--font-texte); }
.cta { background: ${color}; color: var(--creme); }
</style></head><body>
<h1 data-k="title">Paiement de l’acompte</h1>
${criteria.map((id, index) => `<p data-k="c-${index}" data-criterion="${id}">${id}</p>`).join("\n")}
<a class="cta" data-k="cta" data-goto="S-07">Payer 10 €</a>
</body></html>`;

const ALL = ["F-016.1", "F-016.2", "F-011.1"];
const clean = () => ({
  documents: { phone: page(390, ALL), desktop: page(1440, ALL) },
  summary: "L’acompte, la carte et le bouton de paiement.",
});

type Row = Record<string, unknown> & { id: string };

/**
 * The module's table and the spec in memory; the Design, the Functional spec and the module's own operations answered
 * as on board FinMaquettesADessiner (S-05 drawn before S-06). `answers` are Koklo's answers, in turn; an `Error` is
 * thrown instead.
 */
function contextOf(
  options: { answers?: unknown[]; actor?: "awa" | "koklo"; agent?: boolean } = {},
) {
  const rows: Row[] = [];
  const spec: { kind: string; key: string; version: number; data: Record<string, unknown> }[] = [];
  const emit = vi.fn(async () => undefined);
  const matches = (row: Row, where: Record<string, unknown> = {}) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  const answers = [...(options.answers ?? [])];
  const requests: KitDraftRequest[] = [];
  const draft = vi.fn(async (request: KitDraftRequest) => {
    requests.push(request);
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return {
      status: "draft" as const,
      output: answer as Record<string, unknown>,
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
        return S06_BRIEF;
      case "design.system":
        return S06_SYSTEM;
      case "design.markScreenDrawn":
        return { previous: "to_draw", state: "to_review", changed: true };
      case "functional.get": {
        const criteria = CRITERIA[String(input.feature)];
        if (!criteria) throw new Error("no feature");
        return {
          feature: { title: String(input.feature), criteria: criteria.map((text) => ({ text })) },
        };
      }
      case "mockups.screens":
        return {
          journeys: [
            {
              id: "P-resa",
              title: "Réserver",
              screens: FIN_JOURNEYS[0]?.screens.map((id) => ({
                id,
                title: FIN_SCREENS.find((screen) => screen.id === id)?.title ?? id,
                mockup: id === "S-05" ? { revision: 2, supports: ["phone"] } : null,
              })),
            },
          ],
        };
      case "mockups.mockup":
        return {
          screen: input.screenId,
          mockup: { documents: [{ support: "phone", html: S05_PHONE }] },
        };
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
    actor:
      options.actor === "koklo"
        ? { kind: "agent", userId: AWA, agentId: "koklo" }
        : { kind: "person", userId: AWA },
    can: async () => true,
    locale: "fr-FR",
    call,
    emit,
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    people: { names: async () => new Map([[AWA, "Awa Diallo"]]) },
    spec: {
      list: async (kind: string) => spec.filter((item) => item.kind === kind),
      write: async (change: KitSpecChange) => {
        if (change.op !== "create") throw new Error("only creates here");
        const key =
          change.kind === "mockups.document"
            ? `${change.data.screen}/${change.data.support}`
            : String(change.data.screen);
        spec.push({ kind: change.kind, key, version: 1, data: { ...change.data } });
        return { key, version: 1 };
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
  ctx = options.agent === false ? base : withAgent(base, agent);
  return { ctx, rows, spec, emit, call, draft, requests };
}

/** The operation as the doors run a write: `prepare` outside the transaction, then `run`. */
async function draw(ctx: OperationContext, input: Record<string, unknown> = {}) {
  const parsed = await parseOperationInput(drawMockup, {
    projectId: PROJECT,
    screenId: "S-06",
    ...input,
  });
  const prepared = await drawMockup.prepare?.({ input: parsed, ctx });
  return runParsedOperation(drawMockup, parsed, ctx, prepared);
}

describe("Koklo draws a screen (KO-805)", () => {
  it("saves a revision drawn by Koklo on phone and desktop, the screen to review, in a session with its steps", async () => {
    const { ctx, rows, spec, call, emit } = contextOf({ answers: [clean()] });
    const out = await draw(ctx);
    expect(out).toMatchObject({
      screen: "S-06",
      revision: 1,
      supports: ["phone", "desktop"],
      previousState: "to_draw",
      drawnBy: { kind: "koklo", name: "Koklo" },
      retried: false,
      summary: "L’acompte, la carte et le bouton de paiement.",
    });
    expect(out.check.lines.every((line) => line.status === "passed")).toBe(true);
    const yaml = spec.find((item) => item.kind === "mockups.mockup");
    expect(yaml?.data).toMatchObject({ drawnBy: { kind: "koklo", name: "Koklo" }, pushedBy: AWA });
    expect(call).toHaveBeenCalledWith("design.markScreenDrawn", expect.anything());
    // One session by Koklo, pushed, with what it read, drew and checked, all done.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ drawer: "koklo", state: "pushed", startedBy: AWA });
    expect(rows[0]?.tokenId).toBeUndefined();
    const steps = rows[0]?.steps as { label: string; state: string }[];
    expect(steps.map((step) => step.label)).toEqual([
      "A lu la charte validée",
      "A lu F-016, F-011 et 3 critères",
      "A lu les écrans voisins",
      "Dessine sur téléphone et ordinateur",
      "Contrôle le dessin",
    ]);
    expect(steps.every((step) => step.state === "done")).toBe(true);
    expect(emit).toHaveBeenCalledWith(
      "mockups.drawingChanged",
      expect.objectContaining({ state: "pushed" }),
    );
    expect(emit).toHaveBeenCalledWith(
      "mockups.revised",
      expect.objectContaining({ screen: "S-06", drawnBy: "koklo" }),
    );
  });

  it("hands Koklo the brief as data, the format in its instructions, and asks for a long answer", async () => {
    const { ctx, requests } = contextOf({ answers: [clean()] });
    await draw(ctx, { direction: "plus aéré" });
    const [request] = requests;
    expect(request?.instructions).toBe(drawInstructions);
    expect(request?.size).toBe("document");
    expect(request?.request).toBe("plus aéré");
    expect(request?.replaces).toBeUndefined();
    const sources = request?.sources?.join("\n\n") ?? "";
    expect(sources).toContain("# Screen S-06 · Paiement de l’acompte");
    expect(sources).toContain("- Payer 10 €");
    expect(sources).toContain("- Prune: #4A2545 (Boutons)");
    expect(sources).toContain('- Titles: "Fraunces", fallback Georgia');
    expect(sources).toContain("- F-016.2: Le reste se règle au salon.");
    expect(sources).toContain("- F-011.1: L’annulation est gratuite jusqu’à 24 h avant.");
    expect(sources).toContain("- phone: 390 px wide (main)");
    expect(sources).toContain("Neighbouring screen S-05 · Vos coordonnées (the screen before)");
    expect(sources).toContain('data-k="field-phone"');
    expect(sources).toContain(
      "Neighbouring screen S-07 · Confirmation (the screen after): not drawn yet",
    );
    expect(request?.schema).toEqual(drawSchemaOf(["phone", "desktop"]));
  });

  it("retries once with the check's findings when the first drawing uses a colour outside the charte", async () => {
    const red = {
      documents: { phone: page(390, ALL, "#ff0000"), desktop: page(1440, ALL) },
      summary: "",
    };
    const { ctx, requests, rows } = contextOf({ answers: [red, clean()] });
    const out = await draw(ctx);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.replaces).toContain("#ff0000");
    expect(requests[1]?.replaces).toContain("Koklo's check of the earlier drawing");
    expect(out.retried).toBe(true);
    expect(out.check.lines.find((line) => line.id === "charte")?.status).toBe("passed");
    const steps = rows[0]?.steps as { label: string }[];
    expect(steps.at(-1)?.label).toBe("Reprend le dessin : 1 point du contrôle");
  });

  it("saves the second drawing with its warnings when it still misses something: one retry only", async () => {
    const missing = {
      documents: { phone: page(390, ["F-016.1"]), desktop: page(1440, ["F-016.1"]) },
      summary: "",
    };
    const { ctx, requests } = contextOf({ answers: [missing, missing] });
    const out = await draw(ctx);
    expect(requests).toHaveLength(2);
    expect(out.revision).toBe(1);
    expect(out.check.lines.find((line) => line.id === "criteria:F-016")).toMatchObject({
      status: "warning",
      count: { done: 1, total: 2 },
    });
  });

  it("keeps the first drawing when the retry's answer is out of shape", async () => {
    const red = {
      documents: { phone: page(390, ALL, "#ff0000"), desktop: page(1440, ALL) },
      summary: "",
    };
    const { ctx, spec } = contextOf({ answers: [red, { documents: {} }] });
    const out = await draw(ctx);
    expect(out.retried).toBe(true);
    expect(String(spec.find((item) => item.key === "S-06/phone")?.data.html)).toContain("#ff0000");
  });

  it("without an AI key, the session fails and the screen stays as it was", async () => {
    const noKey = new Invalid({ key: "kit.error.agentUnavailable", message: "No AI key" });
    const { ctx, rows, spec, call } = contextOf({ answers: [noKey] });
    await expect(draw(ctx)).rejects.toMatchObject({ messageKey: "kit.error.agentUnavailable" });
    expect(rows[0]).toMatchObject({ drawer: "koklo", state: "failed" });
    expect(spec).toEqual([]);
    expect(call).not.toHaveBeenCalledWith("design.markScreenDrawn", expect.anything());
  });

  it("an answer that is not one page per support fails the session", async () => {
    const { ctx, rows, spec } = contextOf({ answers: [{ documents: { phone: "<p>hi</p>" } }] });
    await expect(draw(ctx)).rejects.toMatchObject({ messageKey: "mockups.error.drawingInvalid" });
    expect(rows[0]?.state).toBe("failed");
    expect(spec).toEqual([]);
  });

  it("where no agent is wired, says so and fails the session", async () => {
    const { ctx, rows } = contextOf({ agent: false });
    await expect(draw(ctx)).rejects.toMatchObject({ messageKey: "kit.error.agentUnavailable" });
    expect(rows[0]?.state).toBe("failed");
  });

  it("does not save a drawing whose session was ended meanwhile", async () => {
    const { ctx, rows, spec } = contextOf({ answers: [clean()] });
    const parsed = await parseOperationInput(drawMockup, { projectId: PROJECT, screenId: "S-06" });
    const prepared = await drawMockup.prepare?.({ input: parsed, ctx });
    Object.assign(rows[0] as Row, { state: "abandoned" });
    await expect(runParsedOperation(drawMockup, parsed, ctx, prepared)).rejects.toMatchObject({
      messageKey: "mockups.error.drawingEnded",
    });
    expect(spec).toEqual([]);
  });

  it("never nests a model run on Koklo's door: Koklo passes the documents it drew", async () => {
    const nested = contextOf({ actor: "koklo" });
    await expect(draw(nested.ctx)).rejects.toMatchObject({ messageKey: "kit.error.agentNested" });
    expect(nested.rows).toEqual([]);
    const passed = contextOf({ actor: "koklo" });
    const out = await draw(passed.ctx, { documents: clean().documents });
    expect(out).toMatchObject({ revision: 1, drawnBy: { kind: "koklo" }, drawing: null });
    expect(passed.rows).toEqual([]);
    expect(passed.draft).not.toHaveBeenCalled();
  });
});

describe("what Koklo reads and answers (KO-805)", () => {
  it("reads one page per support asked, and nothing that is not a page", () => {
    expect(drawingOf(clean(), ["phone", "desktop"])?.documents.desktop).toContain("<html");
    expect(drawingOf({ documents: { phone: page(390, ALL) } }, ["phone", "desktop"])).toBeNull();
    expect(drawingOf({ documents: { phone: 3 } }, ["phone"])).toBeNull();
    expect(drawingOf("no", ["phone"])).toBeNull();
    // A support not asked for is dropped.
    expect(
      Object.keys(
        drawingOf({ documents: { ...clean().documents, tablet: page(768, []) } }, [
          "phone",
          "desktop",
        ])?.documents ?? {},
      ),
    ).toEqual(["phone", "desktop"]);
  });

  it("retries only on what the drawing can fix", () => {
    const fixable = fixableFindings({
      lines: [
        { id: "nocharte", status: "warning" },
        { id: "criteria:F-001", status: "warning", detail: "could not be read" },
        { id: "criteria:F-002", status: "warning", count: { done: 1, total: 2 } },
        { id: "texts", status: "warning", count: { done: 0, total: 1 } },
        { id: "states", status: "passed" },
      ],
    });
    expect(fixable.map((line) => line.id)).toEqual(["criteria:F-002", "texts"]);
    const data = retryData(clean(), fixable);
    expect(data).toContain("## phone");
    expect(data).toContain("## desktop");
  });

  it("cuts a long neighbour and says a neighbour is not drawn", () => {
    const sources = drawSources({
      sheet: {
        id: "S-06",
        title: "Paiement",
        purpose: "",
        journey: null,
        texts: [],
        states: [],
        data: [],
        components: [],
        notes: [],
      },
      charte: null,
      features: [{ id: "F-016", title: null, criteria: null }],
      supports: [],
      neighbours: [
        { id: "S-05", title: "Avant", place: "before", support: "phone", html: "x".repeat(30_000) },
      ],
    });
    expect(sources[1]).toContain("the Design has no charte yet");
    expect(sources[2]).toContain("(its criteria could not be read)");
    expect(sources[3]).toContain("- phone: 390 px wide (main)");
    expect(sources[4]).toContain("(cut here)");
    expect(sources[4]?.length).toBeLessThan(25_000);
  });
});
