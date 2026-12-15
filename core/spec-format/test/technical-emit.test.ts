import { describe, expect, it } from "vitest";
import {
  EmitEnvironmentsError,
  EmitNfrError,
  EmitOperationError,
  EmitStackError,
  type EnvironmentsFileInput,
  emitEnvironmentsYaml,
  emitNfrYaml,
  emitOperationYaml,
  emitStackYaml,
  parseSpecFiles,
} from "../src/index.ts";
import {
  ENVIRONMENTS_PATH,
  NFR_PATH,
  OPERATION_PATH,
  STACK_PATH,
  techFiles,
} from "./technical-helpers.ts";

/** TK-115 batch A (case 1): deterministic emitters; emitting then reading back returns the same entity. */
const { spec } = parseSpecFiles(techFiles());
const stack = spec.stacks[0]?.value;
const operation = spec.operations[0]?.value;
const nfr = spec.nfrs[0]?.value;
const environments = spec.environments[0]?.value;
if (!stack || !operation || !nfr || !environments) throw new Error("spec technique illisible");

const reread = (path: string, content: string) => parseSpecFiles(techFiles({ [path]: content }));
const reversed = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).reverse()) as T;
const keys = (yaml: string) =>
  yaml.split("\n").flatMap((line) => /^([a-z_]+):/.exec(line)?.[1] ?? []);

const CASES = [
  ["choix", STACK_PATH, () => emitStackYaml(stack), () => emitStackYaml(reversed(stack)), "stacks"],
  [
    "opération",
    OPERATION_PATH,
    () => emitOperationYaml(operation),
    () => emitOperationYaml(reversed(operation)),
    "operations",
  ],
  ["exigence", NFR_PATH, () => emitNfrYaml(nfr), () => emitNfrYaml(reversed(nfr)), "nfrs"],
  [
    "environnements",
    ENVIRONMENTS_PATH,
    () => emitEnvironmentsYaml(environments),
    () => emitEnvironmentsYaml(reversed(environments)),
    "environments",
  ],
] as const;

describe("emission then reread", () => {
  it.each(CASES)(
    "%s: same entity, without an issue, idempotent",
    (_name, path, emit, _other, list) => {
      const content = emit();
      const read = reread(path, content);
      expect(read.issues).toEqual([]);
      expect(read.spec[list][0]?.value).toEqual(spec[list][0]?.value);
      expect(content.endsWith("\n")).toBe(true);
      expect(emit()).toBe(content);
    },
  );

  it.each(CASES)("%s: the order of keys does not depend on the input", (_n, _p, emit, other) => {
    expect(other()).toBe(emit());
  });
});

describe("forme canonique", () => {
  it("fixed order of keys", () => {
    expect(keys(emitStackYaml(stack))).toEqual([
      "id",
      "couche",
      "icone",
      "role",
      "statut",
      "recommande",
      "composants",
      "options",
      "criteres",
      "pourquoi",
      "en_clair",
      "exigences",
      "decisions",
    ]);
    expect(keys(emitOperationYaml(operation))).toEqual([
      "id",
      "type",
      "zone",
      "composant",
      "permission",
      "resume",
      "entree",
      "sortie",
      "erreurs",
      "regles",
      "sert",
      "limite",
    ]);
    expect(keys(emitNfrYaml(nfr))).toEqual([
      "id",
      "categorie",
      "titre",
      "cible",
      "enonce",
      "verification",
      "liens",
    ]);
  });

  it("empty lists and objects omitted", () => {
    const text = emitOperationYaml({
      id: "avis.create",
      type: "ecriture",
      zone: "Avis",
      composant: "C-api",
      permission: "interne",
      resume: "Crée un avis.",
    });
    expect(keys(text)).toEqual(["id", "type", "zone", "composant", "permission", "resume"]);
    expect(emitEnvironmentsYaml({})).toBe("{}\n");
  });

  it("a doubtful value stays a text when read back", () => {
    const content = emitStackYaml({ ...stack, options: ["Brevo", "null"], recommande: "null" });
    expect(reread(STACK_PATH, content).spec.stacks[0]?.value.options).toEqual(["Brevo", "null"]);
  });
});

describe("refused values", () => {
  it("each emitter throws its own error with the pointer", () => {
    expect(() => emitStackYaml({ ...stack, options: [] })).toThrow(EmitStackError);
    expect(() => emitOperationYaml({ ...operation, id: "E-x" })).toThrow(EmitOperationError);
    expect(() => emitNfrYaml({ ...nfr, cible: "" })).toThrow(EmitNfrError);
    expect(() => emitNfrYaml({ ...nfr, cible: "" })).toThrow("/cible");
    const leak = { variables: [{ nom: "A", usage: "u", valeur: "x" }] };
    expect(() => emitEnvironmentsYaml(leak as EnvironmentsFileInput)).toThrow(
      EmitEnvironmentsError,
    );
  });
});
