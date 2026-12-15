import { describe, expect, it } from "vitest";
import {
  adrProposalSchema,
  archflowProposalSchema,
  componentDependencySchema,
  componentProposalSchema,
  docSectionProposalSchema,
  jsonSchemaOf,
  PROPOSAL_SCHEMAS,
} from "../src/index.ts";

/** TK-111 batch A: payloads of the `component`, `archflow`, `adr`, `doc_section` proposals (model output = hostile data). */
const COMPONENT = {
  name: "API métier",
  type: "service",
  zone: "Noyau",
  responsibility: "Expose les procédures métier.",
  owns: ["T-user"],
  serves: ["F-001"],
  dependsOn: [
    { to: "C-db", via: "SQL" },
    { to: "C-file", via: "AMQP", async: true },
  ],
  decisions: ["ADR-001"],
  clientSummary: ["Le coeur du produit"],
};
const FLOW = {
  flow: "P-inscription",
  participants: ["RL-visiteur", "C-api"],
  messages: [
    { from: "RL-visiteur", to: "C-api", text: "Envoie le formulaire", reply: "Compte créé" },
    {
      block: "alt",
      label: "Adresse prise",
      messages: [{ from: "C-api", to: "RL-visiteur", text: "Refuse", error: "Doublon" }],
    },
    { block: "separator", label: "Plus tard" },
  ],
  features: ["F-001"],
  rules: ["R-003"],
  decisions: ["ADR-001"],
};
const ADR = {
  title: "Base relationnelle",
  context: "Les données sont liées.",
  decision: "Une base relationnelle.",
  positives: ["Transactions simples"],
  accepted: ["Montée en charge verticale"],
  alternatives: [{ name: "Documentaire", reason: "Trop de liens" }],
  plain: "Une seule base pour rester cohérent.",
  links: ["F-001", "T-user"],
};
const SECTION = { title: "Vue d'ensemble", markdown: "# Vue d'ensemble\n\nLe produit en bref." };

describe("vocabulaire", () => {
  it("four more schemas, in the order of the vocabulary", () => {
    expect(Object.keys(PROPOSAL_SCHEMAS).slice(-13, -9)).toEqual([
      "component",
      "archflow",
      "adr",
      "doc_section",
    ]);
  });
});

describe("componentProposalSchema", () => {
  it("accepts a full component; the C- identifier is never given", () => {
    expect(componentProposalSchema.safeParse(COMPONENT).success).toBe(true);
    expect(componentProposalSchema.safeParse({ ...COMPONENT, id: "C-api" }).success).toBe(false);
  });

  it("refuses type outside the list, malformed link, unknown field, hostile text", () => {
    const bad = (extra: object) =>
      componentProposalSchema.safeParse({ ...COMPONENT, ...extra }).success;
    expect(bad({ type: "lambda" })).toBe(false);
    expect(bad({ owns: ["user"] })).toBe(false);
    expect(bad({ dependsOn: [{ to: "api", via: "SQL" }] })).toBe(false);
    expect(bad({ dependsOn: [{ to: "C-db" }] })).toBe(false);
    expect(bad({ extra: 1 })).toBe(false);
    expect(bad({ name: "voir https://x.fr" })).toBe(false);
    expect(bad({ responsibility: "<b>gras</b>" })).toBe(false);
    expect(bad({ name: "a\nb" })).toBe(false);
    expect(bad({ clientSummary: Array.from({ length: 13 }, (_, i) => `Phrase ${i}`) })).toBe(false);
  });

  it("TK-114b (B615): optional specId C-slug, owns and serves up to 200", () => {
    const parse = (extra: object) =>
      componentProposalSchema.safeParse({ ...COMPONENT, ...extra }).success;
    expect(parse({ specId: "C-api" })).toBe(true);
    expect(parse({ specId: "api" })).toBe(false);
    const tables = (n: number) => Array.from({ length: n }, (_, i) => `T-t${i}`);
    const features = (n: number) =>
      Array.from({ length: n }, (_, i) => `F-${String(i + 1).padStart(3, "0")}`);
    expect(parse({ owns: tables(200), serves: features(200) })).toBe(true);
    expect(parse({ owns: tables(201) })).toBe(false);
    expect(parse({ serves: features(201) })).toBe(false);
  });
});

describe("componentDependencySchema (TK-114c, B635)", () => {
  it("to C-slug, via plain text 1 to 120, optional async, nothing else", () => {
    const ok = (value: object) => componentDependencySchema.safeParse(value).success;
    expect(ok({ to: "C-db", via: "SQL" })).toBe(true);
    expect(ok({ to: "C-db", via: "AMQP", async: true })).toBe(true);
    expect(ok({ to: "db", via: "SQL" })).toBe(false);
    expect(ok({ to: "C-db", via: "" })).toBe(false);
    expect(ok({ to: "C-db", via: "x".repeat(121) })).toBe(false);
    expect(ok({ to: "C-db", via: "voir https://x.fr" })).toBe(false);
    expect(ok({ to: "C-db", via: "SQL", from: "C-api" })).toBe(false);
  });
});

describe("archflowProposalSchema", () => {
  it("accepts messages, alt and separators", () => {
    expect(archflowProposalSchema.safeParse(FLOW).success).toBe(true);
  });

  it("refuses a malformed journey identifier, a participant unknown to the vocabulary, no message, too many messages", () => {
    const bad = (extra: object) => archflowProposalSchema.safeParse({ ...FLOW, ...extra }).success;
    expect(bad({ flow: "inscription" })).toBe(false);
    expect(bad({ participants: ["T-user", "C-api"] })).toBe(false);
    expect(bad({ participants: ["C-api"] })).toBe(false);
    expect(bad({ messages: [] })).toBe(false);
    expect(bad({ messages: Array.from({ length: 61 }, () => FLOW.messages[0]) })).toBe(false);
    expect(bad({ messages: [{ from: "C-api", to: "C-api", text: "x\ny" }] })).toBe(false);
    expect(bad({ messages: [{ block: "boucle", label: "x", messages: [] }] })).toBe(false);
  });
});

describe("adrProposalSchema", () => {
  it("accepts a full decision", () => {
    expect(adrProposalSchema.safeParse(ADR).success).toBe(true);
    expect(adrProposalSchema.safeParse({ ...ADR, plain: undefined }).success).toBe(true);
  });

  it("refuses an incomplete alternative, a link outside the vocabulary, a hostile title, an unknown field, no alternative", () => {
    const bad = (extra: object) => adrProposalSchema.safeParse({ ...ADR, ...extra }).success;
    expect(bad({ alternatives: [{ name: "x" }] })).toBe(false);
    expect(bad({ alternatives: [] })).toBe(false);
    expect(bad({ links: ["X-1"] })).toBe(false);
    expect(bad({ title: "![x](y)" })).toBe(false);
    expect(bad({ id: "ADR-001" })).toBe(false);
    expect(bad({ decision: "" })).toBe(false);
  });
});

describe("docSectionProposalSchema", () => {
  it("accepts a title and a multi-line text; refuses link, tag, empty, unknown field", () => {
    expect(docSectionProposalSchema.safeParse(SECTION).success).toBe(true);
    const bad = (extra: object) =>
      docSectionProposalSchema.safeParse({ ...SECTION, ...extra }).success;
    expect(bad({ markdown: "voir https://x.fr" })).toBe(false);
    expect(bad({ markdown: "<script>x</script>" })).toBe(false);
    expect(bad({ markdown: "" })).toBe(false);
    expect(bad({ title: "a\nb" })).toBe(false);
    expect(bad({ path: "../x" })).toBe(false);
  });
});

describe("JSON schema asked of the provider", () => {
  it.each(["component", "archflow", "adr", "doc_section"] as const)("%s: closed object", (kind) => {
    const schema = jsonSchemaOf(PROPOSAL_SCHEMAS[kind]) as {
      type?: string;
      additionalProperties?: unknown;
    };
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
  });
});

describe("TK-114d: actors of the component, specId of the taken-over flow (B650, B655)", () => {
  it("actors: RL-slug, 20 at most", () => {
    const parse = (actors: unknown) =>
      componentProposalSchema.safeParse({ ...COMPONENT, actors }).success;
    expect(parse(["RL-colocataire", "RL-invite"])).toBe(true);
    expect(parse(["colocataire"])).toBe(false);
    expect(parse(["C-api"])).toBe(false);
    expect(parse(Array.from({ length: 20 }, (_, i) => `RL-r${i}`))).toBe(true);
    expect(parse(Array.from({ length: 21 }, (_, i) => `RL-r${i}`))).toBe(false);
  });

  it("archflow: optional specId P-slug", () => {
    const parse = (specId: unknown) =>
      archflowProposalSchema.safeParse({ ...FLOW, specId }).success;
    expect(parse("P-inscription")).toBe(true);
    expect(parse("C-api")).toBe(false);
    expect(archflowProposalSchema.safeParse(FLOW).success).toBe(true);
  });
});
