import { describe, expect, it } from "vitest";
import { contractOf, orpcPath, zodOfType } from "../src/domain/contract.ts";
import { operationKey } from "../src/domain/operations.ts";
import { SALON_DATA } from "./context.ts";

/** KO-1309: the contract is generated from the sheet and Data's fields, never guessed. Pure. */
describe("contractOf", () => {
  const rdvCreate = {
    id: "rdv.create",
    call: "POST /rendez-vous",
    input: [
      { name: "creneau_id", field: "rendez_vous.creneau_id" },
      { name: "employee_id", field: "rendez_vous.employee_id" },
    ],
    output: [{ name: "id", field: "rendez_vous.id" }],
  };

  it("types rdv.create's creneau_id as a uuid from Data (a reference is a uuid)", () => {
    const contract = contractOf(rdvCreate, SALON_DATA);
    expect(contract.input[0]).toEqual({
      name: "creneau_id",
      field: "rendez_vous.creneau_id",
      zod: "z.uuid()",
      required: true,
      source: "data",
    });
    expect(contract.missing).toEqual([]);
    expect(contract.code).toBe(
      [
        "// generated from the sheet",
        "export const rdv_create = oc",
        '  .route({ method: "POST", path: "/rendez-vous" })',
        "  .input(z.object({",
        "    creneau_id: z.uuid(),",
        "    employee_id: z.uuid().optional(),",
        "  }))",
        "  .output(z.object({",
        "    id: z.uuid(),",
        "  }));",
      ].join("\n"),
    );
  });

  it("follows a reference even where its type is not a uuid, and the sheet's required over Data's", () => {
    const tables = [
      { id: "a", fields: [{ name: "b_id", type: "text", reference: "b", required: false }] },
    ];
    const contract = contractOf(
      { id: "a.get", input: [{ name: "b_id", field: "a.b_id", required: true }] },
      tables,
    );
    expect(contract.input[0]).toMatchObject({ zod: "z.uuid()", required: true });
    // No call: no route line, empty objects stay on one line.
    expect(contract.code).toBe(
      "// generated from the sheet\nexport const a_get = oc\n  .input(z.object({\n    b_id: z.uuid(),\n  }))\n  .output(z.object({}));",
    );
  });

  it("types each of Data's field types", () => {
    expect(
      ["uuid", "text", "integer", "decimal", "boolean", "timestamp", "date", "time", "json"].map(
        (type) => zodOfType(type),
      ),
    ).toEqual([
      "z.uuid()",
      "z.string()",
      "z.number().int()",
      "z.number()",
      "z.boolean()",
      "z.iso.datetime()",
      "z.iso.date()",
      "z.iso.time()",
      "z.unknown()",
    ]);
    expect(zodOfType("enum", { values: ["confirme", "annule"] })).toBe(
      'z.enum(["confirme", "annule"])',
    );
    expect(zodOfType("text", { max: 80 })).toBe("z.string().max(80)");
    expect(zodOfType("uuid[]")).toBe("z.array(z.uuid())");
  });

  it("lists a field Data does not hold once, typed from its own type else unknown, with a comment", () => {
    const contract = contractOf(
      {
        id: "rdv.note",
        call: "POST /rendez-vous/:id/note",
        input: [
          { name: "note", field: "rendez_vous.note_cliente", type: "text" },
          { name: "avis", field: "avis.texte" },
        ],
        output: [{ name: "note", field: "rendez_vous.note_cliente" }],
      },
      SALON_DATA,
      { generated: "généré depuis la fiche", missing: "absent des Données" },
    );
    expect(contract.missing).toEqual(["rendez_vous.note_cliente", "avis.texte"]);
    expect(contract.input.map((field) => [field.zod, field.source])).toEqual([
      ["z.string()", "missing"],
      ["z.unknown()", "missing"],
    ]);
    expect(contract.code).toContain("    avis: z.unknown(), // avis.texte absent des Données");
    expect(contract.path).toBe("/rendez-vous/{id}/note");
  });

  it("types a field of its own from its type, and quotes a name that is no identifier", () => {
    const contract = contractOf(
      {
        id: "horaires.set",
        call: "PUT /salon/horaires",
        input: [{ name: "jours[]", type: "date" }],
      },
      [],
    );
    expect(contract.input[0]).toMatchObject({ zod: "z.iso.date()", source: "own" });
    expect(contract.code).toContain('    "jours[]": z.iso.date(),');
    expect(orpcPath("/a/:id/b/:other_id")).toBe("/a/{id}/b/{other_id}");
  });
});

describe("operationKey", () => {
  it("keeps a `<zone>.<verb>` given, else makes one from the zone and the call's method, unique", () => {
    expect(operationKey({ id: "rdv.create" }, [])).toBe("rdv.create");
    expect(operationKey({ group: "creneaux", call: "GET /creneaux" }, [])).toBe("creneaux.get");
    expect(operationKey({ call: "DELETE /rendez-vous/:id" }, [])).toBe("rendez-vous.delete");
    expect(operationKey({ group: "salon", call: "PUT /x" }, ["salon.set"])).toBe("salon.set2");
    expect(operationKey({ title: "Sans appel" }, [])).toBe("api.run");
  });
});
