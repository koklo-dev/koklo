import { describe, expect, it } from "vitest";
import {
  type ArchitectureCoverageInput,
  architectureChecks,
  architectureCoverage,
  closesSyncCycle,
  synchronousGraph,
} from "../src/index.ts";

/**
 * TK-114b (B616): architecture coverage, shared by the warnings and by the worker's coverage pass.
 * Unserved features, journeys without a technical flow, tables without an owner, and the covered / total counters.
 */
const ids = (...values: string[]) => values.map((id) => ({ value: { id } }));
const component = (id: string, possede: string[], sert: string[]) => ({
  value: { id, possede, sert },
});

const INPUT: ArchitectureCoverageInput = {
  features: ids("F-001", "F-002", "F-003"),
  flows: ids("P-a", "P-b"),
  tables: ids("T-salle", "T-user", "T-log"),
  components: [
    component("C-api", ["T-user"], ["F-002"]),
    component("C-db", ["T-salle", "T-user"], []),
  ],
  archFlows: ids("P-b"),
};

describe("architectureCoverage", () => {
  it("gaps in input order and covered / total counters", () => {
    expect(architectureCoverage(INPUT)).toEqual({
      unservedFeatures: ["F-001", "F-003"],
      missingFlows: ["P-a"],
      unownedTables: ["T-log"],
      isolatedComponents: ["C-api", "C-db"],
      rolesWithoutApp: [],
      directFlows: [],
      counts: {
        features: { covered: 1, total: 3 },
        flows: { covered: 1, total: 2 },
        tables: { covered: 2, total: 3 },
        links: { covered: 0, total: 2 },
        roles: { covered: 0, total: 0 },
      },
    });
  });

  it("empty architecture: everything is a gap; nothing to cover: 0/0", () => {
    const empty = { features: [], flows: [], tables: [], components: [], archFlows: [] };
    expect(architectureCoverage(empty).counts).toEqual({
      features: { covered: 0, total: 0 },
      flows: { covered: 0, total: 0 },
      tables: { covered: 0, total: 0 },
      links: { covered: 0, total: 0 },
      roles: { covered: 0, total: 0 },
    });
    const bare = { ...INPUT, components: [], archFlows: [] };
    expect(architectureCoverage(bare).unservedFeatures).toEqual(["F-001", "F-002", "F-003"]);
    expect(architectureCoverage(bare).unownedTables).toEqual(["T-salle", "T-user", "T-log"]);
  });

  it("a component that serves an unknown feature does not count it", () => {
    const stray = { ...INPUT, components: [component("C-x", ["T-absente"], ["F-999"])] };
    expect(architectureCoverage(stray).counts.features).toEqual({ covered: 0, total: 3 });
    expect(architectureCoverage(stray).counts.tables).toEqual({ covered: 0, total: 3 });
  });
});

/** TK-114c (B633): isolated component = no link to or from another known component; never an `ext`. */
describe("architectureCoverage, isolated components", () => {
  const linked = (
    id: string,
    depend_de: { vers: string; mode?: string }[] = [],
    type = "service",
  ) => ({ value: { id, possede: [], sert: [], type, depend_de } });
  const spec = (components: ReturnType<typeof linked>[]) => ({
    ...INPUT,
    components,
  });

  it("outgoing or incoming link: linked; itself and unknown target: isolated; ext excluded", () => {
    const coverage = architectureCoverage(
      spec([
        linked("C-web", [{ vers: "C-api" }]),
        linked("C-api"),
        linked("C-seul", [{ vers: "C-seul" }]),
        linked("C-perdu", [{ vers: "C-absent" }]),
        linked("C-mail", [], "ext"),
        linked("C-job", [{ vers: "C-mail", mode: "asynchrone" }]),
      ]),
    );
    expect(coverage.isolatedComponents).toEqual(["C-seul", "C-perdu"]);
    expect(coverage.counts.links).toEqual({ covered: 3, total: 5 });
  });

  it("component without depend_de (reduced input): isolated", () => {
    expect(architectureCoverage(INPUT).isolatedComponents).toEqual(["C-api", "C-db"]);
  });
});

describe("closesSyncCycle (B635)", () => {
  const graph = synchronousGraph([
    { id: "C-a", depend_de: [{ vers: "C-b" }] },
    { id: "C-b", depend_de: [{ vers: "C-c" }] },
    { id: "C-c", depend_de: [] },
    { id: "C-d", depend_de: [{ vers: "C-a", mode: "asynchrone" }] },
  ]);

  it("a synchronous link that returns to its origin closes a cycle", () => {
    expect(closesSyncCycle(graph, "C-c", "C-a")).toBe(true);
    expect(closesSyncCycle(graph, "C-a", "C-a")).toBe(true);
  });

  it("no way back: no cycle; an asynchronous edge is not one", () => {
    expect(closesSyncCycle(graph, "C-a", "C-c")).toBe(false);
    expect(closesSyncCycle(graph, "C-a", "C-d")).toBe(false);
    expect(closesSyncCycle(graph, "C-x", "C-y")).toBe(false);
  });
});

/**
 * TK-114d (B651, B652): shape of Toto, 5 roles without an entry application and 22 flows that call a service directly.
 * Made-up data.
 */
const TOTO_ROLES = [
  "RL-colocataire",
  "RL-admin-colocation",
  "RL-visiteur",
  "RL-gestionnaire",
  "RL-invite",
];
const typed = (id: string, type: string, acteurs: string[] = []) => ({
  value: { id, possede: [], sert: [], type, acteurs },
});
const directFlow = (id: string, role: string, service: string) => ({
  value: {
    id,
    participants: [role, service],
    messages: [
      { bloc: "alt", libelle: "Sinon", messages: [{ de: service, vers: role, texte: "Refuse" }] },
      { bloc: "separateur", libelle: "Plus tard" },
    ],
  },
});
const TOTO: ArchitectureCoverageInput = {
  features: [],
  tables: [],
  flows: ids(...Array.from({ length: 22 }, (_, i) => `P-flux-${i + 1}`)),
  roles: ids(...TOTO_ROLES),
  components: [
    typed("C-ecran-liste-de-courses", "app"),
    typed("C-page-de-transparence", "app"),
    typed("C-courses", "service"),
    typed("C-base", "store"),
  ],
  archFlows: Array.from({ length: 22 }, (_, i) =>
    directFlow(`P-flux-${i + 1}`, TOTO_ROLES[i % 5] as string, i % 2 ? "C-courses" : "C-base"),
  ),
};

describe("architectureCoverage, roles and direct flows (TK-114d)", () => {
  it("Toto: 5 roles without an application, 0/5, 22 direct flows", () => {
    const coverage = architectureCoverage(TOTO);
    expect(coverage.rolesWithoutApp).toEqual(TOTO_ROLES);
    expect(coverage.counts.roles).toEqual({ covered: 0, total: 5 });
    expect(coverage.directFlows).toHaveLength(22);
    expect(coverage.directFlows[0]).toBe("P-flux-1");
  });

  it("role among the actors of an app, or that exchanges with an app in a flow: covered", () => {
    const [app, other, ...rest] = TOTO.components;
    const coverage = architectureCoverage({
      ...TOTO,
      components: [
        typed(app?.value.id as string, "app", ["RL-colocataire", "RL-fantome"]),
        other as (typeof TOTO.components)[number],
        ...rest,
      ],
      archFlows: [
        ...TOTO.archFlows,
        {
          value: {
            id: "P-flux-23",
            messages: [{ de: "RL-invite", vers: "C-page-de-transparence" }],
          },
        },
      ],
    });
    expect(coverage.rolesWithoutApp).toEqual([
      "RL-admin-colocation",
      "RL-visiteur",
      "RL-gestionnaire",
    ]);
    expect(coverage.counts.roles).toEqual({ covered: 2, total: 5 });
  });

  it("actors of a component that is not an app: ignored", () => {
    const coverage = architectureCoverage({
      ...TOTO,
      components: [typed("C-courses", "service", ["RL-colocataire"])],
    });
    expect(coverage.rolesWithoutApp).toContain("RL-colocataire");
  });

  it("an ext or app component, or an unknown target, does not make a flow direct", () => {
    const flow = (id: string, to: string) => ({
      value: { id, messages: [{ de: "RL-visiteur", vers: to }] },
    });
    const coverage = architectureCoverage({
      ...TOTO,
      components: [typed("C-mail", "ext"), typed("C-web", "app"), typed("C-api", "service")],
      archFlows: [
        flow("P-a", "C-mail"),
        flow("P-b", "C-web"),
        flow("P-c", "C-absent"),
        flow("P-d", "C-api"),
      ],
    });
    expect(coverage.directFlows).toEqual(["P-d"]);
  });

  it("architectureChecks: no new warning code", () => {
    const spec = {
      features: [],
      tables: [],
      flows: TOTO.flows,
      components: TOTO.components.map(({ value }) => ({
        value: {
          id: value.id,
          type: value.type as "app",
          nom: value.id,
          zone: "Z",
          responsabilite: "R",
          possede: [],
          sert: [],
          acteurs: [],
          depend_de: [],
          decisions: [],
        },
      })),
      archFlows: TOTO.archFlows.map(({ value }) => ({ value: { id: value.id } })),
    };
    const codes = new Set(architectureChecks(spec).map((warning) => warning.code));
    expect([...codes].every((code) => code.startsWith("ARCH_"))).toBe(true);
    expect(codes.has("ARCH_FLOW_MISSING")).toBe(false);
    expect(codes.size).toBe(0);
  });
});
