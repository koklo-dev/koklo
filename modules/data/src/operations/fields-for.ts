import { defineOperation, z } from "@koklo/kit";
import { DATA_FIELD_TYPES, fieldsFor as pick } from "../domain/fields-for.ts";
import { readTables } from "./diagram.ts";

const fieldOut = z.object({
  name: z.string(),
  type: z.enum(DATA_FIELD_TYPES),
  required: z.boolean(),
  note: z.string().nullable(),
  reference: z.string().nullable(),
  personal: z.boolean(),
});

export const fieldsForOutput = z.object({
  tables: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      role: z.string(),
      fields: z.array(fieldOut),
    }),
  ),
  /** Name by name, in the order given, the table and the fields each resolved to (KO-1311). */
  matched: z.array(z.object({ name: z.string(), table: z.string(), fields: z.array(z.string()) })),
  /** The names that match no table and no field. */
  unknown: z.array(z.string()),
});
export type DataFieldsFor = z.output<typeof fieldsForOutput>;

/**
 * `data.fieldsFor` (KO-1304): the tables and fields a list of names speaks of, for the Design's brief and the coding
 * agent (KO-1311). A name is a table (`clientes`, or its title `Clientes`, or `Cliente`), a table's field
 * (`clientes.telephone`, `Cliente.téléphone`) or a field alone (`telephone`, in every table that has one).
 */
export const fieldsFor = defineOperation({
  id: "data.fieldsFor",
  summary:
    "Gives the tables and fields of the Data deliverable that a list of `names` speaks of: a table (its id or title, singular or plural, accents ignored: `Créneau` is `creneaux`) with all its fields, `table.field` for one field (`Créneau.début` is `creneaux.debut`), or a field name alone in every table that holds it; each field with its type, whether it is required, its note, the table it references and whether it holds personal data. `matched` says what each name resolved to (its table and fields); names that match nothing are listed in `unknown`.",
  permission: "data.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    names: z.array(z.string().trim().min(1).max(120)).min(1).max(50),
    version: z.string().trim().max(32).optional(),
  }),
  output: fieldsForOutput,
  async run({ input, ctx }) {
    const { tables } = await readTables(ctx, input.version);
    return pick(tables, input.names);
  },
});
