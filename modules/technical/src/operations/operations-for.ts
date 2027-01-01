import { defineOperation, z } from "@koklo/kit";
import { OPERATION_ACCESS } from "../domain/operations.ts";

/** The kind of an operation of the API (`core/spec-format`, KO-1301). */
const OPERATION_KIND = "technical.operation";

export const operationsForOutput = z.object({
  operations: z.array(
    z.object({
      /** `rdv.create`. */
      id: z.string(),
      title: z.string(),
      /** `POST /rendez-vous`; null while the sheet names no call. */
      call: z.string().nullable(),
      who: z.string(),
      access: z.enum(OPERATION_ACCESS).nullable(),
      /** The features given that call it, in the operation's order. */
      features: z.array(z.string()),
    }),
  ),
});
export type TechnicalOperationsFor = z.output<typeof operationsForOutput>;

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

/**
 * `technical.operationsFor` (KO-1311): the operations of the API that a list of features calls, for the Design's brief
 * (what the coding agent receives for a screen: the operations the screen calls are those of the features it serves).
 */
export const operationsFor = defineOperation({
  id: "technical.operationsFor",
  summary:
    "Gives the operations of the API (`rdv.create`) that the features given (`F-004`) call, as their sheets say: each with its title, its call (`POST /rendez-vous`), who calls it, whether it reads or writes, and which of the features given call it, in key order. `technical.contract` gives one operation's generated contract.",
  permission: "technical.read",
  effect: "read",
  input: z.object({
    projectId: z.uuid(),
    features: z
      .array(
        z
          .string()
          .trim()
          .regex(/^F-\d{3,}$/),
      )
      .max(100),
  }),
  output: operationsForOutput,
  async run({ input, ctx }) {
    const wanted = new Set(input.features);
    const items = await ctx.spec.list(OPERATION_KIND);
    return {
      operations: items
        .flatMap((item) => {
          const data = item.data as Readonly<Record<string, unknown>>;
          const features = strings(data.features).filter((feature) => wanted.has(feature));
          if (features.length === 0) return [];
          const access = OPERATION_ACCESS.find((value) => value === data.access) ?? null;
          return [
            {
              id: item.key,
              title: typeof data.title === "string" ? data.title : item.key,
              call: typeof data.call === "string" ? data.call : null,
              who: typeof data.who === "string" ? data.who : "",
              access,
              features,
            },
          ];
        })
        .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true })),
    };
  },
});
