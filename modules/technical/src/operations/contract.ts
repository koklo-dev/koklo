import { defineOperation, NotFound, type OperationContext, z } from "@koklo/kit";
import { type ContractSheetField, type ContractTable, contractOf } from "../domain/contract.ts";

/** The kind of an operation of the API (`core/spec-format`, KO-1301). */
const OPERATION_KIND = "technical.operation";

const contractField = z.object({
  name: z.string(),
  field: z.string().nullable(),
  zod: z.string(),
  required: z.boolean(),
  source: z.enum(["data", "own", "missing"]),
});

export const contractOutput = z.object({
  id: z.string(),
  title: z.string(),
  call: z.string().nullable(),
  who: z.string(),
  /** The route's name, method and oRPC path. */
  name: z.string(),
  method: z.string().nullable(),
  path: z.string().nullable(),
  input: z.array(contractField),
  output: z.array(contractField),
  /** The route, as TypeScript: `Contrat généré`. */
  code: z.string(),
  /**
   * What Data gave: `read` (its tables, the fields checked), `empty` (Data holds no table yet) or `unavailable` (Data is
   * off, or the person may not read it). The fields are checked against Data only when it was `read`.
   */
  data: z.enum(["read", "empty", "unavailable"]),
  /** The Data fields the sheet names and Data does not hold (`rendez_vous.couleur`): the sheet warns and names them. */
  missing: z.array(z.string()),
  /** No feature of the Functional spec calls it: the sheet warns. */
  uncalled: z.boolean(),
});
export type TechnicalContract = z.output<typeof contractOutput>;

interface DataDiagram {
  readonly tables: number;
}

interface DataFieldsFor {
  readonly tables: readonly ContractTable[];
}

/**
 * The tables of Data that the sheet's fields name, through `data.diagram` (whether Data holds any table) and
 * `data.fieldsFor` (their fields, with the person's own right to read Data). `unavailable` where Data is off.
 */
async function dataTables(
  ctx: OperationContext,
  projectId: string,
  fields: readonly ContractSheetField[],
): Promise<{ state: "read" | "empty" | "unavailable"; tables: readonly ContractTable[] }> {
  try {
    const diagram = await ctx.call<DataDiagram>("data.diagram", { projectId });
    if (diagram.tables === 0) return { state: "empty", tables: [] };
    const names = [
      ...new Set(fields.flatMap((field) => (field.field ? [field.field.split(".")[0]] : []))),
    ].filter((name): name is string => Boolean(name));
    if (names.length === 0) return { state: "read", tables: [] };
    const picked = await ctx.call<DataFieldsFor>("data.fieldsFor", { projectId, names });
    return { state: "read", tables: picked.tables };
  } catch {
    return { state: "unavailable", tables: [] };
  }
}

const sheetFields = (value: unknown): ContractSheetField[] =>
  Array.isArray(value)
    ? value.filter(
        (field): field is ContractSheetField =>
          typeof field === "object" && field !== null && typeof field.name === "string",
      )
    : [];

/**
 * `technical.contract` (KO-1309): the contract generated from an operation's sheet, the oRPC route with its zod input
 * and output typed from the Data deliverable's fields, and the sheet's checks: a Data field the sheet names that Data
 * does not hold, an operation no feature calls.
 */
export const contract = defineOperation({
  id: "technical.contract",
  summary:
    "Generates the contract of one operation of the API (`id`, such as `rdv.create`) from its sheet: the oRPC route (method and path) with its zod input and output, each field that carries a Data field (`rendez_vous.creneau_id`) typed from the Data deliverable (a reference is a uuid), the others from their own type. Also says which Data fields the sheet names that Data does not hold (`missing`, checked only when Data could be read) and whether no feature of the Functional spec calls the operation (`uncalled`).",
  permission: "technical.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    id: z.string().trim().min(1).max(80),
  }),
  output: contractOutput,
  async run({ input, ctx }) {
    const found = (await ctx.spec.list(OPERATION_KIND)).find((item) => item.key === input.id);
    if (!found) {
      throw new NotFound({
        key: "kit.error.notFound",
        message: `No operation ${input.id} in the technique`,
      });
    }
    const data = found.data as Readonly<Record<string, unknown>>;
    const inputFields = sheetFields(data.input);
    const outputFields = sheetFields(data.output);
    const read = await dataTables(ctx, input.projectId, [...inputFields, ...outputFields]);
    const call = typeof data.call === "string" ? data.call : null;
    const generated = contractOf(
      { id: found.key, input: inputFields, output: outputFields, ...(call ? { call } : {}) },
      read.tables,
      {
        generated: ctx.t("technical.contract.generated"),
        missing: ctx.t(
          read.state === "unavailable"
            ? "technical.contract.uncheckedComment"
            : "technical.contract.missingComment",
        ),
      },
    );
    const features = Array.isArray(data.features) ? data.features : [];
    return {
      id: found.key,
      title: typeof data.title === "string" ? data.title : found.key,
      call,
      who: typeof data.who === "string" ? data.who : "",
      ...generated,
      input: [...generated.input],
      output: [...generated.output],
      data: read.state,
      missing: read.state === "read" ? [...generated.missing] : [],
      uncalled: features.length === 0,
    };
  },
});
