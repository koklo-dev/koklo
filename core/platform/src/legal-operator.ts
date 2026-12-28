import { z } from "zod";

/**
 * The operator of a Koklo: who runs it, where it is hosted, whom to write to. The privacy notice and the legal notice
 * (`/privacy`, `/legal`) print these facts. Koklo's authors cannot know them, so the software ships none: the operator
 * sets them on the server (`KOKLO_OPERATOR`, see `docs/legal.md`) and the API serves them at `/api/legal/operator`.
 * A field left at `null` is shown on the page as a visible placeholder, with a banner that says the page is not
 * finished.
 */
export interface Operator {
  /** Name of the person or company that runs this Koklo. */
  readonly name: string | null;
  /** Legal form, e.g. the kind of company or "individual". */
  readonly legalForm: string | null;
  /** Registration number(s), if the operator has any. */
  readonly registration: string | null;
  /** Postal address of the operator. */
  readonly address: string | null;
  /** Where people write to the operator. */
  readonly contactEmail: string | null;
  /** Who is responsible for the publication, when the law of the operator's country asks for it. */
  readonly publicationDirector: string | null;
  /** Hosting provider's name. */
  readonly hostName: string | null;
  /** Hosting provider's postal address (and phone number, if the law of the operator's country asks for it). */
  readonly hostAddress: string | null;
  /** Where the servers are: country or region of the data. */
  readonly hostRegion: string | null;
  /** The data protection contact: a person, a role or an address. */
  readonly dataProtectionContact: string | null;
  /** The authority people can complain to, in the operator's country. */
  readonly supervisoryAuthority: string | null;
  /** The legal basis of each purpose, in the operator's words. */
  readonly legalBasis: string | null;
  /** How long database backups are kept. */
  readonly backupRetention: string | null;
  /** When the operator last reviewed both pages, written as the operator likes to read it. */
  readonly lastUpdated: string | null;
}

/** Every field the pages print, so a test and the placeholder banner can walk them. */
export const OPERATOR_FIELDS = [
  "name",
  "legalForm",
  "registration",
  "address",
  "contactEmail",
  "publicationDirector",
  "hostName",
  "hostAddress",
  "hostRegion",
  "dataProtectionContact",
  "supervisoryAuthority",
  "legalBasis",
  "backupRetention",
  "lastUpdated",
] as const satisfies readonly (keyof Operator)[];

export type OperatorField = (typeof OPERATOR_FIELDS)[number];

/** Nothing claimed: what a Koklo shows until its operator fills the facts in. */
export const EMPTY_OPERATOR: Operator = Object.fromEntries(
  OPERATOR_FIELDS.map((field) => [field, null]),
) as unknown as Operator;

const OperatorInput = z.strictObject(
  Object.fromEntries(
    OPERATOR_FIELDS.map((field) => [field, z.string().max(2000).nullish()]),
  ) as Record<OperatorField, z.ZodOptional<z.ZodNullable<z.ZodString>>>,
);

/**
 * Reads the operator's facts from their JSON form (`KOKLO_OPERATOR`): an object whose keys are `OPERATOR_FIELDS`, each
 * a string or left out. A blank value counts as left out. An unknown key or a value of another type is refused, so a
 * typo in a field name never goes unnoticed.
 */
export function parseOperator(json: string | undefined): Operator {
  if (json === undefined || json.trim() === "") return EMPTY_OPERATOR;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error("Invalid configuration (KOKLO_OPERATOR: not valid JSON)");
  }
  const parsed = OperatorInput.safeParse(raw);
  if (!parsed.success) {
    const fields = parsed.error.issues
      .flatMap((issue) => ("keys" in issue ? issue.keys : [issue.path.join(".") || "(root)"]))
      .join(", ");
    throw new Error(
      `Invalid configuration (KOKLO_OPERATOR: unexpected or invalid fields: ${fields})`,
    );
  }
  const values = parsed.data as Partial<Record<OperatorField, string | null>>;
  return Object.fromEntries(
    OPERATOR_FIELDS.map((field) => {
      const value = values[field]?.trim();
      return [field, value ? value : null];
    }),
  ) as unknown as Operator;
}
