import { type KitSpecChange, type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { design } from "../koklo.module.ts";
import { finDesignFicheEntities, finEmailsChange } from "../src/demo/fin-design.ts";
import { getBrief } from "../src/operations/brief.ts";
import {
  markScreenChangeRequested,
  markScreenDrawn,
  markScreenSent,
  markScreenValidated,
  updateScreen,
} from "../src/operations/versions.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const MARIE = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";

/** The Functional spec of v0.1.0 as `functional.list` gives it: F-004, F-005, F-006 with 3, 3 and 2 criteria. */
const FEATURES = [
  { id: "F-004", title: "Voir les créneaux libres", criteriaCount: 3 },
  { id: "F-005", title: "Choisir un créneau", criteriaCount: 3 },
  { id: "F-006", title: "Choisir une employée", criteriaCount: 2 },
];

/** What `data.fieldsFor` answers for S-04's names: `Créneau.début` and `Employée.prénom` in Data, the others not. */
const DATA_FIELDS = {
  tables: [
    {
      id: "creneaux",
      title: "Créneaux",
      role: "Les plages ouvertes à la réservation",
      fields: [
        {
          name: "debut",
          type: "timestamp",
          required: true,
          note: null,
          reference: null,
          personal: false,
        },
      ],
    },
    {
      id: "employees",
      title: "Employées",
      role: "Les personnes qui reçoivent les clientes",
      fields: [
        {
          name: "prenom",
          type: "text",
          required: true,
          note: null,
          reference: null,
          personal: true,
        },
      ],
    },
  ],
  matched: [
    { name: "Créneau.début", table: "creneaux", fields: ["debut"] },
    { name: "Employée.prénom", table: "employees", fields: ["prenom"] },
  ],
  unknown: ["Créneau.libre", "Prestation.durée"],
};

/** What `technical.operationsFor` answers for F-004, F-005, F-006. */
const OPERATIONS = [
  {
    id: "cre.list",
    title: "Lister les créneaux libres",
    call: "GET /creneaux",
    who: "Cliente",
    access: "read",
    features: ["F-004"],
  },
  {
    id: "rdv.create",
    title: "Réserver un créneau",
    call: "POST /rendez-vous",
    who: "Cliente",
    access: "write",
    features: ["F-005", "F-006"],
  },
];

interface Stored {
  kind: string;
  key: string;
  version: number;
  data: Record<string, unknown>;
  plannedFor?: string | null;
}

/** Board FinDesignFiche's spec in memory; `functional`: what `functional.list` answers, or that it fails. */
function contextOf(
  options: {
    /** `earlier`: the features are not in the screen's version's list (planned for another version, or not yet). */
    functional?: "ok" | "off" | "earlier";
    team?: boolean;
    write?: boolean;
    signed?: boolean;
    evolution?: boolean;
    /** What the Mockups module answers (KO-804): S-04 drawn, or nothing (the module off). */
    mockups?: boolean;
    /** The project's versions (KO-810): 0.1.0 and 0.2.0 unless said. */
    versions?: string[];
    /** The version whose Design is frozen (KO-810). */
    frozen?: string;
    /** What the Data module answers (KO-1311): the salon's `Créneau.début` and `Employée.prénom`, empty, or off. */
    data?: "salon" | "empty" | "forbidden";
    /** Whether the Technical module answers the operations S-04's features call (KO-1311). */
    technical?: boolean;
  } = {},
) {
  const store: Stored[] = finDesignFicheEntities(MARIE, "lea", "awa").map((entity) => ({
    kind: entity.kind,
    key: entity.key,
    version: 1,
    data: JSON.parse(JSON.stringify(entity.data)),
    ...(entity.plannedFor === undefined ? {} : { plannedFor: entity.plannedFor }),
  }));
  const calls: { operation: string; input: unknown }[] = [];
  const writes: KitSpecChange[] = [];
  const evolved: {
    key: string;
    version: string;
    data: Record<string, unknown>;
    revision: number;
  }[] = options.evolution
    ? [{ key: "S-14", version: "0.2.0", data: finEmailsChange(MARIE) as never, revision: 2 }]
    : [];
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: "awa" },
    can: async (permission: string) =>
      permission === "team.members"
        ? options.team !== false
        : permission === "design.write"
          ? options.write !== false
          : true,
    people: { names: async () => new Map() },
    call: async (operation: string, input: unknown) => {
      calls.push({ operation, input });
      if (operation.startsWith("data.")) {
        if (!options.data) throw new Error("data is off");
        if (options.data === "forbidden") throw new Error("forbidden");
        if (operation === "data.diagram") return { tables: options.data === "empty" ? 0 : 6 };
        return DATA_FIELDS;
      }
      if (operation.startsWith("technical.")) {
        if (!options.technical) throw new Error("technical is off");
        return { operations: OPERATIONS };
      }
      if (operation.startsWith("mockups.")) {
        if (!options.mockups) throw new Error("mockups is off");
        if (operation === "mockups.instructions") {
          return { screen: "S-04", instructions: "# Drawing S-04: instructions for the agent" };
        }
        return {
          screen: "S-04",
          mockup: {
            revision: 2,
            documents: [
              { support: "phone", state: "drawn", html: "<p>phone</p>", bytes: 12 },
              { support: "desktop", state: "tooLarge", html: null, bytes: 600_000 },
            ],
          },
        };
      }
      if (options.functional === "off") throw new Error("functional is off");
      if (options.functional === "earlier" && (input as { version?: string }).version !== "all") {
        return { features: [], total: 0 };
      }
      return { features: FEATURES, total: FEATURES.length };
    },
    spec: {
      list: async (kind: string) =>
        store
          .filter((item) => item.kind === kind)
          .map(({ key, version, data, plannedFor }) => ({
            key,
            version,
            data,
            ...(plannedFor === undefined ? {} : { plannedFor }),
          })),
      versions: async () =>
        [
          { number: "0.1.0", current: !options.signed, signed: options.signed === true },
          { number: "0.2.0", current: options.signed === true, signed: false },
        ]
          .filter((version) => (options.versions ?? ["0.1.0", "0.2.0"]).includes(version.number))
          .map((version) =>
            version.number === options.frozen
              ? { ...version, deliverables: { design: "frozen" } }
              : version,
          ),
      evolutions: async () => evolved.map((item) => ({ ...item })),
      snapshot: async () => [],
      write: async (change: KitSpecChange) => {
        writes.push(change);
        if (change.op !== "update") throw new Error("not here");
        if (change.evolution) {
          const held = evolved.find(
            (entry) => entry.key === change.key && entry.version === change.evolution,
          );
          if ((held?.revision ?? 0) !== change.baseVersion) throw new Error("conflict");
          if (held) {
            held.data = { ...change.data };
            held.revision += 1;
          } else {
            evolved.push({
              key: change.key,
              version: change.evolution,
              data: { ...change.data },
              revision: 1,
            });
          }
          return { key: change.key, version: held?.revision ?? 1 };
        }
        const item = store.find((entry) => entry.kind === change.kind && entry.key === change.key);
        if (!item || item.version !== change.baseVersion) throw new Error("conflict");
        item.data = { ...change.data };
        item.version += 1;
        return { key: item.key, version: item.version };
      },
    },
    db: { select: async () => [] },
  } as unknown as OperationContext;
  return { ctx, store, calls, writes, evolved };
}

describe("design.brief (KO-709): what the coding agent receives", () => {
  it("gives S-04's sheet: Chez Marie, not drawn, its components, texts, states, data, notes", async () => {
    const { ctx } = contextOf();
    const brief = await runOperation(getBrief, { projectId: PROJECT, screenId: "S-04" }, ctx);
    expect(brief.screen).toEqual({
      id: "S-04",
      title: "Choix du créneau",
      purpose: "La semaine, les heures libres, l’employée.",
      journey: { id: "P-resa", title: "Réserver" },
      state: "with_client",
      plannedFor: "0.1.0",
      at: null,
      baseVersion: 1,
      locked: false,
    });
    expect(brief.mockup).toEqual({
      state: "not_drawn",
      supports: ["phone", "desktop"],
      revision: null,
      documents: [],
    });
    expect(brief.instructions).toBeNull();
    expect(brief.components.map((component) => [component.name, component.inSystem])).toEqual([
      ["Barre d’étapes", true],
      ["Puce de jour", true],
      ["Bouton d’heure", true],
      ["Liste déroulante", false],
      ["Bouton principal", true],
    ]);
    expect(brief.components[0]?.role).toBe("Où en est la réservation");
    expect(brief.texts).toHaveLength(9);
    expect([brief.texts[0], brief.texts.at(-1)]).toEqual(["Choisissez un créneau", "Continuer"]);
    expect(brief.states).toEqual([
      "Chargement",
      "Aucun créneau libre cette semaine",
      "Créneau pris entre-temps",
    ]);
    expect(brief.data).toEqual({
      from: "screen",
      fields: ["Créneau.début", "Créneau.libre", "Employée.prénom", "Prestation.durée"],
      typed: [],
      missing: [],
    });
    expect(brief.operations).toEqual([]);
    expect(brief.notes.map((note) => note.support)).toEqual(["phone", "desktop"]);
    expect(brief.system).toMatchObject({ revision: 1, state: "validated" });
    expect(brief.command).toBe("koklo design pull S-04");
    expect(brief.driftLimit).toBe(4);
  });

  it("types the data shown from the Data deliverable and flags what it does not hold (KO-1311)", async () => {
    const { ctx, calls } = contextOf({ data: "salon" });
    const brief = await runOperation(getBrief, { projectId: PROJECT, screenId: "S-04" }, ctx);
    expect(brief.data.from).toBe("data");
    expect(brief.data.fields).toEqual([
      "Créneau.début",
      "Créneau.libre",
      "Employée.prénom",
      "Prestation.durée",
    ]);
    expect(brief.data.typed[0]).toEqual({
      name: "Créneau.début",
      table: "creneaux",
      tableTitle: "Créneaux",
      field: "debut",
      type: "timestamp",
      required: true,
      note: null,
      reference: null,
      personal: false,
    });
    expect(brief.data.typed.map((field) => `${field.table}.${field.field}`)).toEqual([
      "creneaux.debut",
      "employees.prenom",
    ]);
    expect(brief.data.missing).toEqual(["Créneau.libre", "Prestation.durée"]);
    expect(calls.find((call) => call.operation === "data.fieldsFor")?.input).toEqual({
      projectId: PROJECT,
      names: ["Créneau.début", "Créneau.libre", "Employée.prénom", "Prestation.durée"],
    });
  });

  it("keeps the sheet's own list where Data holds no table or cannot be read (KO-1311)", async () => {
    for (const data of ["empty", "forbidden"] as const) {
      const { ctx, calls } = contextOf({ data });
      const brief = await runOperation(getBrief, { projectId: PROJECT, screenId: "S-04" }, ctx);
      expect(brief.data).toMatchObject({ from: "screen", typed: [], missing: [] });
      expect(brief.data.fields).toHaveLength(4);
      if (data === "empty") {
        expect(calls.some((call) => call.operation === "data.fieldsFor")).toBe(false);
      }
    }
  });

  it("names the operations the screen's features call where the Technical module is on (KO-1311)", async () => {
    const { ctx, calls } = contextOf({ technical: true });
    const brief = await runOperation(getBrief, { projectId: PROJECT, screenId: "S-04" }, ctx);
    expect(brief.operations.map((operation) => [operation.id, operation.call])).toEqual([
      ["cre.list", "GET /creneaux"],
      ["rdv.create", "POST /rendez-vous"],
    ]);
    expect(calls.find((call) => call.operation === "technical.operationsFor")?.input).toEqual({
      projectId: PROJECT,
      features: ["F-004", "F-005", "F-006"],
    });
  });

  it("gives the current mockup and the drawing instructions where the Mockups app is on (KO-804)", async () => {
    const { ctx } = contextOf({ mockups: true });
    const brief = await runOperation(getBrief, { projectId: PROJECT, screenId: "S-04" }, ctx);
    expect(brief.mockup).toEqual({
      state: "drawn",
      supports: ["phone", "desktop"],
      revision: 2,
      // A document too large to render is left out.
      documents: [{ support: "phone", html: "<p>phone</p>" }],
    });
    expect(brief.instructions).toContain("instructions for the agent");
    expect(brief.system?.validated?.at).toEqual(expect.any(String));
  });

  it("lists S-04's features F-004, F-005, F-006 with their 8 criteria, through functional.list", async () => {
    const { ctx, calls } = contextOf();
    const brief = await runOperation(getBrief, { projectId: PROJECT, screenId: "s-04" }, ctx);
    expect(brief.features).toEqual([
      { id: "F-004", title: "Voir les créneaux libres", criteria: 3 },
      { id: "F-005", title: "Choisir un créneau", criteria: 3 },
      { id: "F-006", title: "Choisir une employée", criteria: 2 },
    ]);
    expect(brief.criteria).toBe(8);
    expect(calls.filter((call) => call.operation.startsWith("functional."))).toEqual([
      {
        operation: "functional.list",
        input: { projectId: PROJECT, version: "0.1.0", page: 1, pageSize: 100 },
      },
    ]);
  });

  it("counts the criteria of a feature its screen's version does not plan (KO-811)", async () => {
    const { ctx, calls } = contextOf({ functional: "earlier" });
    const brief = await runOperation(getBrief, { projectId: PROJECT, screenId: "S-04" }, ctx);
    expect(brief.features.map((feature) => feature.criteria)).toEqual([3, 3, 2]);
    expect(brief.criteria).toBe(8);
    expect(
      calls
        .filter((call) => call.operation === "functional.list")
        .map((call) => (call.input as { version: string }).version),
    ).toEqual(["0.1.0", "all"]);
  });

  it("names the features without counts where the Functional spec cannot be read", async () => {
    const { ctx } = contextOf({ functional: "off" });
    const brief = await runOperation(getBrief, { projectId: PROJECT, screenId: "S-04" }, ctx);
    expect(brief.features.map((feature) => feature.criteria)).toEqual([null, null, null]);
    expect(brief.criteria).toBeNull();
  });

  it("reads a screen as a later version has it, and says when its version is locked", async () => {
    const { ctx } = contextOf({ signed: true, evolution: true });
    const there = await runOperation(
      getBrief,
      { projectId: PROJECT, screenId: "S-14", versionId: "v0.2.0" },
      ctx,
    );
    expect(there.screen).toMatchObject({ at: "0.2.0", baseVersion: 2, locked: false });
    expect(there.data.fields).toEqual(["Points de fidélité gagnés"]);
    const own = await runOperation(getBrief, { projectId: PROJECT, screenId: "S-14" }, ctx);
    expect(own.screen).toMatchObject({ at: null, baseVersion: 1, locked: true });
    expect(own.data.fields).toEqual([]);
  });

  it("refuses an unknown screen, an unknown version, and the client side", async () => {
    await expect(
      runOperation(getBrief, { projectId: PROJECT, screenId: "S-99" }, contextOf().ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.noScreen" });
    await expect(
      runOperation(
        getBrief,
        { projectId: PROJECT, screenId: "S-04", versionId: "0.9.0" },
        contextOf().ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.noVersion" });
    await expect(
      runOperation(
        getBrief,
        { projectId: PROJECT, screenId: "S-04" },
        contextOf({ team: false }).ctx,
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is a read of design.read, served on the three doors with the module's operations", () => {
    const operation = design.operations.find((item) => item.id === "design.brief");
    expect(operation).toMatchObject({ permission: "design.read", effect: "read" });
  });
});

describe("design.updateScreen edits the sheet in place (KO-709)", () => {
  it("writes the components, texts, states, data and per-support notes of S-04", async () => {
    const { ctx, store } = contextOf();
    const out = await runOperation(
      updateScreen,
      {
        projectId: PROJECT,
        screenId: "S-04",
        baseVersion: 1,
        components: ["Barre d’étapes", " Barre d’étapes ", "Bouton principal"],
        texts: ["Choisissez un créneau", "Continuer", "Continuer"],
        states: ["Chargement"],
        data: ["Créneau.début"],
        notes: { phone: "", desktop: "la semaine à droite." },
      },
      ctx,
    );
    expect(out.changed).toBe(true);
    expect(out.screen).toMatchObject({
      components: ["Barre d’étapes", "Bouton principal"],
      texts: ["Choisissez un créneau", "Continuer", "Continuer"],
      states: ["Chargement"],
      data: ["Créneau.début"],
      notes: { desktop: "la semaine à droite." },
    });
    const saved = store.find((item) => item.key === "S-04")?.data;
    expect(saved).toMatchObject({ notes: { desktop: "la semaine à droite." } });
    expect(saved?.notes).not.toHaveProperty("phone");
    const brief = await runOperation(getBrief, { projectId: PROJECT, screenId: "S-04" }, ctx);
    expect(brief.screen.baseVersion).toBe(2);
    expect(brief.notes).toEqual([{ support: "desktop", text: "la semaine à droite." }]);
  });
});

describe("design.markScreenDrawn: a new revision of the mockup sends the screen back to review (KO-802)", () => {
  it("sets S-04, with Marie, to review; leaves S-05 already to review as it is", async () => {
    const { ctx, store, writes } = contextOf();
    const out = await runOperation(markScreenDrawn, { projectId: PROJECT, screenId: "S-04" }, ctx);
    expect(out).toEqual({
      screenId: "S-04",
      title: "Choix du créneau",
      previous: "with_client",
      state: "to_review",
      changed: true,
      versionId: null,
    });
    expect(store.find((item) => item.key === "S-04")?.data.state).toBe("to_review");
    const again = await runOperation(
      markScreenDrawn,
      { projectId: PROJECT, screenId: "S-04" },
      ctx,
    );
    expect(again.changed).toBe(false);
    expect(writes).toHaveLength(1);
    expect(
      markScreenDrawn.log?.({ input: { projectId: PROJECT, screenId: "S-04" }, output: again }),
    ).toBeNull();
  });

  it("refuses a screen not on the list, one of a signed version, and the client", async () => {
    await expect(
      runOperation(markScreenDrawn, { projectId: PROJECT, screenId: "S-99" }, contextOf().ctx),
    ).rejects.toMatchObject({ messageKey: "design.error.noScreen" });
    await expect(
      runOperation(
        markScreenDrawn,
        { projectId: PROJECT, screenId: "S-04", versionId: "0.1.0" },
        contextOf({ signed: true, versions: ["0.1.0"] }).ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.noLaterVersion" });
    await expect(
      runOperation(
        markScreenDrawn,
        { projectId: PROJECT, screenId: "S-04", versionId: "0.2.0" },
        contextOf({ frozen: "0.2.0" }).ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.versionLocked" });
    await expect(
      runOperation(
        markScreenDrawn,
        { projectId: PROJECT, screenId: "S-04" },
        contextOf({ team: false }).ctx,
      ),
    ).rejects.toBeTruthy();
  });
});

describe("design.markScreenDrawn and markScreenSent follow the screen's versions (KO-810)", () => {
  it("writes S-04's change for v0.2.0 when v0.1.0's Design is frozen, the screen itself untouched", async () => {
    const { ctx, store, evolved } = contextOf({ frozen: "0.1.0" });
    const before = JSON.stringify(store.find((item) => item.key === "S-04")?.data);
    const out = await runOperation(markScreenDrawn, { projectId: PROJECT, screenId: "S-04" }, ctx);
    expect(out).toMatchObject({ previous: "with_client", changed: true, versionId: "0.2.0" });
    expect(JSON.stringify(store.find((item) => item.key === "S-04")?.data)).toBe(before);
    expect(evolved).toEqual([
      expect.objectContaining({ key: "S-04", version: "0.2.0", revision: 1 }),
    ]);
    expect(evolved[0]?.data.state).toBe("to_review");
    expect(
      markScreenDrawn.log?.({ input: { projectId: PROJECT, screenId: "S-04" }, output: out }),
    ).toMatchObject({ key: "design.log.screenDrawnFor" });
    // Drawn again: its change for v0.2.0 is already to review.
    const again = await runOperation(
      markScreenDrawn,
      { projectId: PROJECT, screenId: "S-04" },
      ctx,
    );
    expect(again).toMatchObject({ changed: false, versionId: "0.2.0" });
    // Then sent to the client for v0.2.0, S-04 itself still as v0.1.0 froze it.
    const sent = await runOperation(
      markScreenSent,
      { projectId: PROJECT, screenId: "S-04", versionId: "0.2.0" },
      ctx,
    );
    expect(sent).toMatchObject({ previous: "to_review", state: "with_client", changed: true });
    expect(evolved[0]?.data.state).toBe("with_client");
    expect(JSON.stringify(store.find((item) => item.key === "S-04")?.data)).toBe(before);
  });

  it("names a later version explicitly, and refuses one below the screen's", async () => {
    const { ctx, evolved } = contextOf();
    const out = await runOperation(
      markScreenDrawn,
      { projectId: PROJECT, screenId: "S-04", versionId: "0.2.0" },
      ctx,
    );
    expect(out.versionId).toBe("0.2.0");
    expect(evolved).toHaveLength(1);
    await expect(
      runOperation(
        markScreenDrawn,
        { projectId: PROJECT, screenId: "S-04", versionId: "0.3.0" },
        ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "design.error.noVersion" });
  });
});

describe("design.markScreenSent: the team sends a reviewed screen to the client (KO-806)", () => {
  it("sets S-05, to review, with the client; leaves it so when sent again", async () => {
    const { ctx, store, writes } = contextOf();
    const input = { projectId: PROJECT, screenId: "S-05" };
    const out = await runOperation(markScreenSent, input, ctx);
    expect(out).toEqual({
      screenId: "S-05",
      title: "Vos coordonnées",
      previous: "to_review",
      state: "with_client",
      changed: true,
    });
    expect(store.find((item) => item.key === "S-05")?.data.state).toBe("with_client");
    expect(markScreenSent.log?.({ input, output: out })).toEqual({
      key: "design.log.screenSent",
      params: { id: "S-05", title: "Vos coordonnées" },
    });
    const again = await runOperation(markScreenSent, input, ctx);
    expect(again).toMatchObject({ previous: "with_client", changed: false });
    expect(writes).toHaveLength(1);
  });

  it("refuses a screen to draw, one validated, one of a signed version, and the client", async () => {
    const send = (screenId: string, options = {}) =>
      runOperation(markScreenSent, { projectId: PROJECT, screenId }, contextOf(options).ctx);
    await expect(send("S-06")).rejects.toMatchObject({ messageKey: "design.error.screenNotDrawn" });
    await expect(send("S-01")).rejects.toMatchObject({
      messageKey: "design.error.screenValidated",
    });
    await expect(send("S-99")).rejects.toMatchObject({ messageKey: "design.error.noScreen" });
    await expect(send("S-05", { signed: true })).rejects.toMatchObject({
      messageKey: "design.error.versionLocked",
    });
    await expect(send("S-05", { team: false })).rejects.toBeTruthy();
  });
});

describe("design.markScreenValidated and markScreenChangeRequested: her answer on a screen (KO-808)", () => {
  const client = { team: false, write: false };
  const input = { projectId: PROJECT, screenId: "S-04" };

  it("sets S-04, with her, validated when she validates it", async () => {
    const { ctx, store } = contextOf(client);
    const out = await runOperation(markScreenValidated, input, ctx);
    expect(out).toEqual({ screenId: "S-04", title: "Choix du créneau", state: "validated" });
    expect(store.find((item) => item.key === "S-04")?.data.state).toBe("validated");
    expect(markScreenValidated.log?.({ input, output: out })).toEqual({
      key: "design.log.screenValidated",
      params: { id: "S-04", title: "Choix du créneau" },
    });
    await expect(runOperation(markScreenValidated, input, ctx)).rejects.toMatchObject({
      messageKey: "design.error.screenValidated",
    });
  });

  it("sends S-04 back to the team, to review, when she asks for a change", async () => {
    const { ctx, store } = contextOf(client);
    const out = await runOperation(markScreenChangeRequested, input, ctx);
    expect(out).toEqual({ screenId: "S-04", title: "Choix du créneau", state: "to_review" });
    expect(store.find((item) => item.key === "S-04")?.data.state).toBe("to_review");
    expect(markScreenChangeRequested.log?.({ input, output: out })).toMatchObject({
      key: "design.log.screenChangeRequested",
    });
    await expect(runOperation(markScreenChangeRequested, input, ctx)).rejects.toMatchObject({
      messageKey: "design.error.screenNotWithClient",
    });
  });

  it("refuses the team, a screen not with her, not on the list, or of a signed version", async () => {
    const answer = (screenId: string, options = {}) =>
      runOperation(
        markScreenValidated,
        { projectId: PROJECT, screenId },
        contextOf({ ...client, ...options }).ctx,
      );
    await expect(runOperation(markScreenValidated, input, contextOf().ctx)).rejects.toMatchObject({
      messageKey: "design.error.screenClientOnly",
    });
    await expect(answer("S-05")).rejects.toMatchObject({
      messageKey: "design.error.screenNotWithClient",
    });
    await expect(answer("S-01")).rejects.toMatchObject({
      messageKey: "design.error.screenValidated",
    });
    await expect(answer("S-99")).rejects.toMatchObject({ messageKey: "design.error.noScreen" });
    await expect(answer("S-04", { signed: true })).rejects.toMatchObject({
      messageKey: "design.error.versionLocked",
    });
  });
});
