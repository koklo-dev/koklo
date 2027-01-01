import { Invalid, z } from "@koklo/kit";

/**
 * A choice of the stack, a requirement and an environment, as a person writes them (KO-1308). The files themselves are
 * `core/spec-format`'s `technical.choice` (`tech/stack/<id>.yaml`), `technical.requirement` (`nfr/NFR-nnn.yaml`) and
 * `technical.environment` (`tech/environments/<id>.yaml`), which the codec checks whole; a module imports only the Kit,
 * so the shapes are written again here, and the API's tests check they stay the format's.
 */

/** An item's id: lower case, digits, `_` or `-` (`paiement`, `recette`). */
export const ITEM_ID = /^[a-z0-9][a-z0-9_-]{0,62}$/;
/** A requirement's id: `NFR-001`. */
export const REQUIREMENT_ID = /^NFR-\d{3,}$/;
/** A secret's name, as an environment variable (`STRIPE_SECRET_KEY`): the value is never written. */
export const SECRET_NAME = /^[A-Z][A-Z0-9_]*$/;
/** Where a choice stands: settled, or still to settle (`À trancher`). */
export const CHOICE_STATUSES = ["chosen", "open"] as const;
export type ChoiceStatus = (typeof CHOICE_STATUSES)[number];

const oneLine = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim());
const label = (max: number) => oneLine(max).pipe(z.string().min(1));
/** An optional line: an empty one is left out, so the file holds only what was written. */
const optionalLine = (max: number) =>
  oneLine(max)
    .optional()
    .transform((value) => (value ? value : undefined));

/** Keys whose value is undefined are left out, so the file holds only what was written. */
const compact = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

/**
 * A choice of the stack: the role it fills (`Paiement`), whether it is settled, the choice (`Stripe`) and why; an open
 * one may list the options weighed (`Brevo`, `Twilio`). Without a status, a choice named is settled and none is open.
 */
export const ChoiceInput = z
  .object({
    role: label(120),
    status: z.enum(CHOICE_STATUSES).optional(),
    choice: optionalLine(120),
    options: z.array(label(120)).max(20).default([]),
    why: oneLine(1000).default(""),
  })
  .transform((value) =>
    compact({ ...value, status: value.status ?? (value.choice ? "chosen" : "open") }),
  )
  .refine((value) => value.status !== "chosen" || value.choice !== undefined, {
    path: ["choice"],
    message: "a settled choice names what was chosen",
  });
export type ChoiceData = z.output<typeof ChoiceInput>;

/** A requirement: what the site must hold (`Le site est en ligne`) and its measurable target (`99,5 % par mois`). */
export const RequirementInput = z
  .object({
    title: label(200),
    target: label(200),
    statement: oneLine(1000).default(""),
    verification: optionalLine(500),
  })
  .transform(compact);
export type RequirementData = z.output<typeof RequirementInput>;

/**
 * An environment: its address, how it is put online, the data it runs on, and the names of its secrets. A secret is
 * named here (checked by `secretNameIssue`), never given: the host refuses a secret value anywhere in the spec.
 */
export const EnvironmentInput = z
  .object({
    title: label(120),
    address: oneLine(300).default(""),
    deployment: oneLine(300).default(""),
    dataSet: oneLine(300).default(""),
    secrets: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
    notes: optionalLine(1000),
  })
  .transform(compact);
export type EnvironmentData = z.output<typeof EnvironmentInput>;

/**
 * The position (1, 2…) of the first secret that is not a variable's name: a value pasted there (`sk_live_…`) is refused
 * by its position, so the refusal never repeats it.
 */
export function secretNameIssue(secrets: readonly unknown[]): number | null {
  const index = secrets.findIndex(
    (secret) => typeof secret !== "string" || !SECRET_NAME.test(secret) || secret.length > 80,
  );
  return index === -1 ? null : index + 1;
}

/** Refuses an environment whose secrets are not all names (`technical.error.secretName`). */
export function checkSecretNames(data: Readonly<Record<string, unknown>>): void {
  const index = secretNameIssue(Array.isArray(data.secrets) ? data.secrets : []);
  if (index === null) return;
  throw new Invalid({
    key: "technical.error.secretName",
    params: { index },
    message: `The secret ${index} is not a variable's name: an environment names its secrets, never their values`,
  });
}

/** The next requirement's id, after every one used (deleted ones included): `NFR-007`. */
export function nextRequirementId(used: readonly string[]): string {
  const highest = used.reduce((max, id) => {
    const number = REQUIREMENT_ID.test(id) ? Number(id.slice(4)) : 0;
    return Math.max(max, number);
  }, 0);
  return `NFR-${String(highest + 1).padStart(3, "0")}`;
}

/** A requirement's key: the `NFR-nnn` given (the Kit refuses it when it is taken), else the next one. */
export function requirementKey(
  data: Readonly<Record<string, unknown>>,
  used: readonly string[],
): string {
  const given = typeof data.id === "string" ? data.id : "";
  return REQUIREMENT_ID.test(given) ? given : nextRequirementId(used);
}

/** A choice's key: the id given, else its role in lower case words joined by `_` (`paiement`), made unique. */
export function choiceKey(
  data: Readonly<Record<string, unknown>>,
  used: readonly string[],
): string {
  const given = typeof data.id === "string" ? data.id.trim() : "";
  if (given !== "") return given;
  const base =
    String(data.role ?? "")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "choix";
  let key = base;
  for (let rank = 2; used.includes(key); rank += 1) key = `${base}_${rank}`;
  return key;
}
