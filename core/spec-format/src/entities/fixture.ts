import { z } from "zod";
import { fixtureId, PATTERNS, tableId } from "./ids.ts";

/** Number of rows of a set written in the spec (the real volume is generated on the server, TK-110). */
export const FIXTURE_ROWS_MAX = 200;
/** With a `generation` block, the stored rows are the seed: 50 at most (B485). */
export const FIXTURE_GENERATED_STORED_MAX = 50;
export const FIXTURE_TOTAL_MAX = 100000;

/** Reserved domains: the data of a set is always fictitious (B383). */
export const RESERVED_EMAIL_DOMAINS = [
  "exemple.fr",
  "exemple.com",
  "example.com",
  "example.org",
  "example.net",
] as const;

const EMAIL_LIKE = /[^\s@]+@([^\s@]+)/g;

/** Domains of the addresses that look like an email in `value`, outside the reserved list. */
const foreignDomains = (value: string): string[] =>
  [...value.matchAll(EMAIL_LIKE)]
    .map((match) => (match[1] ?? "").toLowerCase().replace(/[.,;:!?)]+$/, ""))
    .filter((domain) => !(RESERVED_EMAIL_DOMAINS as readonly string[]).includes(domain));

/** True if `value` contains an email address whose domain is not reserved (data always fictitious). */
export const hasForeignEmailDomain = (value: string): boolean => foreignDomains(value).length > 0;

const FIELD_KEY = z.string().regex(PATTERNS.fieldName);
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Closed rules of a generated field: the value of row k only depends on (seed, k). */
export const FixtureRuleSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("sequence"),
    prefixe: z.string().max(40).optional(),
    debut: z.number().int().min(0).optional(),
  }),
  z.strictObject({
    type: z.literal("choix"),
    valeurs: z.array(z.string().min(1).max(100)).min(1).max(50),
  }),
  z.strictObject({ type: z.literal("entier"), min: z.number().int(), max: z.number().int() }),
  z.strictObject({
    type: z.literal("date"),
    debut: isoDay,
    jours: z.number().int().min(0).max(36500),
  }),
  z.strictObject({ type: z.literal("nom") }),
  z.strictObject({ type: z.literal("email") }),
]);
export type FixtureRule = z.output<typeof FixtureRuleSchema>;

/** `generation` block: `total` rows at most 100,000, the rows beyond `lignes` are generated on demand. */
export const FixtureGenerationSchema = z.strictObject({
  graine: z.number().int().min(0),
  total: z.number().int().min(1).max(FIXTURE_TOTAL_MAX),
  regles: z.record(FIELD_KEY, FixtureRuleSchema),
});
export type FixtureGeneration = z.output<typeof FixtureGenerationSchema>;

const scalar = z.union([z.string(), z.number(), z.boolean()]);

/** Example set `data/fixtures/FX-<slug>.yaml` (B383): rows typed after the table, fictitious values. */
export const FixtureSchema = z
  .strictObject({
    id: fixtureId,
    titre: z.string().min(1),
    table: tableId,
    locale: z
      .string()
      .regex(/^[a-z]{2}(-[A-Z]{2})?$/)
      .default("fr-FR"),
    lignes: z.array(z.record(FIELD_KEY, scalar)).max(FIXTURE_ROWS_MAX),
    generation: FixtureGenerationSchema.optional(),
  })
  .superRefine((fixture, context) => {
    const { generation, lignes } = fixture;
    if (generation !== undefined && lignes.length > FIXTURE_GENERATED_STORED_MAX) {
      context.addIssue({
        code: "custom",
        path: ["lignes"],
        message: `Avec generation, au plus ${FIXTURE_GENERATED_STORED_MAX} lignes stockées`,
      });
    }
    if (generation !== undefined && generation.total < lignes.length) {
      context.addIssue({
        code: "custom",
        path: ["generation", "total"],
        message: "Le total ne peut pas être inférieur au nombre de lignes stockées",
      });
    }
    fixture.lignes.forEach((row, index) => {
      for (const [key, value] of Object.entries(row)) {
        if (typeof value !== "string" || !hasForeignEmailDomain(value)) continue;
        context.addIssue({
          code: "custom",
          path: ["lignes", index, key],
          message:
            "Une adresse e-mail d'un jeu d'exemple porte un domaine réservé (exemple.fr, exemple.com, example.com, example.org, example.net)",
        });
      }
    });
  });

export type Fixture = z.output<typeof FixtureSchema>;
