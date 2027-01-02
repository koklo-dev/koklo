/**
 * Structural schemas of manifests: they check that every field is there with the right type. Naming and
 * cross-module rules live in `validate.ts`, which needs a well-formed manifest to give clear messages.
 */
import { z } from "zod";
import { DESKTOP_PAGES, JOURNEY_STAGES } from "./app.ts";
import { OPERATION_EFFECTS } from "./operation.ts";
import { REVIEWABLE_DELIVERABLES } from "./review.ts";
import { TABLE_SCOPES } from "./table.ts";
import { WIDGET_SIZES } from "./widget.ts";

const zodSchema = z.custom<z.ZodType>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    typeof (value as { safeParse?: unknown }).safeParse === "function",
  { error: "must be a zod schema" },
);
const fn = z.custom<() => unknown>((value) => typeof value === "function", {
  error: "must be a function",
});
const text = z.string().min(1, { error: "must not be empty" });
const names = z.array(z.string());

function made(kind: string, helper: string) {
  return z.literal(kind, { error: `must be created with ${helper}` });
}

const operation = z.object({
  kind: made("operation", "defineOperation"),
  id: z.string(),
  summary: text,
  permission: z.string(),
  input: zodSchema,
  output: zodSchema,
  effect: z.enum(OPERATION_EFFECTS),
  run: fn,
  log: fn.optional(),
});

const route = z.object({ path: z.string(), load: fn, permission: z.string().optional() });
const sidebarItem = z.object({
  id: z.string(),
  label: text,
  icon: text.optional(),
  route: z.string(),
  permission: z.string().optional(),
  group: text.optional(),
  within: z.boolean().optional(),
});
const desktop = z
  .strictObject({ page: z.enum(DESKTOP_PAGES), order: z.number().optional() })
  .optional();
const appView = {
  routes: z.array(route),
  sidebar: z.array(sidebarItem),
  start: z.string().optional(),
};
const attention = z.strictObject({ operation: z.string(), permission: z.string(), load: fn });

const clientApp = z.strictObject({
  ...appView,
  title: text,
  icon: text,
  color: z.string().optional(),
  permission: z.string().optional(),
  subtitle: text.optional(),
  dynamicSidebar: z.boolean().optional(),
  order: z.number().int().optional(),
  stage: z.enum(JOURNEY_STAGES).optional(),
  waiting: z.strictObject({ purpose: text, need: text, stage: text }).optional(),
  attention: attention.optional(),
  koklo: z.strictObject({ message: z.string().optional() }).optional(),
});

const clientGroup = z.strictObject({
  joins: text,
  label: text,
  stage: z.enum(JOURNEY_STAGES).optional(),
  permission: z.string().optional(),
  routes: z.array(route),
  sidebar: z.array(sidebarItem),
  section: fn.optional(),
  start: z.string().optional(),
  attention: z.union([attention, z.array(attention).min(1)]).optional(),
});

const app = z.object({
  kind: made("app", "defineApp"),
  id: z.string(),
  title: text,
  icon: text,
  permission: z.string(),
  subtitle: text.optional(),
  ...appView,
  desktop,
  dynamicSidebar: z.boolean().optional(),
  pathInUrl: z.boolean().optional(),
  color: z.string().optional(),
  folder: z.array(z.string()).max(6).optional(),
  client: clientApp.optional(),
  clientGroup: clientGroup.optional(),
  sections: z
    .array(z.strictObject({ id: z.string(), load: fn, group: z.string().optional() }))
    .optional(),
});

const widget = z.object({
  kind: made("widget", "defineWidget"),
  id: z.string(),
  title: text,
  icon: z.string().optional(),
  sizes: z.array(z.enum(WIDGET_SIZES)).min(1, { error: "must list at least one size" }),
  defaultSize: z.enum(WIDGET_SIZES).optional(),
  permissions: names,
  emptyState: z.object({
    message: text,
    action: z.object({ label: text, route: z.string() }).optional(),
  }),
  desktop,
  load: fn,
});

const availableWhen = z.strictObject({
  purpose: text,
  after: z
    .array(
      z.strictObject({
        event: z.string(),
        need: text,
        stage: text,
        unlockedBy: text.optional(),
        action: text.optional(),
      }),
    )
    .min(1, { error: "must list at least one step" }),
});

const job = z.object({
  kind: made("job", "defineJob"),
  id: z.string(),
  summary: text,
  input: zodSchema,
  schedule: z.string().optional(),
  retries: z.int().nonnegative().optional(),
  run: fn,
});

const subscription = z.object({
  kind: made("subscription", "defineSubscription"),
  id: z.string(),
  event: z.string(),
  optional: z.boolean().optional(),
  summary: text,
  run: fn,
});

const table = z.object({
  kind: made("table", "defineTable"),
  name: z.string(),
  scope: z.enum(TABLE_SCOPES),
  allColumns: z.array(z.object({ key: z.string(), name: z.string() })),
  personColumns: names,
});

const seedState = z.object({
  name: z.string(),
  summary: text,
  extends: z.string().optional(),
  run: fn,
});

const seed = z.object({
  kind: made("seed", "defineSeed"),
  run: fn.optional(),
  states: z.array(seedState).optional(),
});

export const moduleShape = z.strictObject({
  kind: made("module", "defineModule"),
  id: z.string(),
  name: text,
  color: z.string(),
  spaces: names.min(1, { error: "must list at least one space template, e.g. product" }),
  permissions: names,
  clientOnly: names.optional(),
  operations: z.array(operation),
  apps: z.array(app).optional(),
  widgets: z.array(widget).optional(),
  entities: z.array(z.object({ kind: text })).optional(),
  tables: z.array(table).optional(),
  migrations: z.union([text, z.instanceof(URL)]).optional(),
  jobs: z.array(job).optional(),
  events: z.record(z.string(), zodSchema).optional(),
  subscriptions: z.array(subscription).optional(),
  availableWhen: availableWhen.optional(),
  requires: names.optional(),
  review: z
    .strictObject({
      deliverable: z.enum(REVIEWABLE_DELIVERABLES),
      summary: z.string(),
      groups: z.string().optional(),
      acceptGroup: z.string().optional(),
      proposal: z.string().optional(),
      acceptProposal: z.string().optional(),
      dismissProposal: z.string().optional(),
    })
    .optional(),
  validation: z
    .strictObject({
      deliverable: z.enum(REVIEWABLE_DELIVERABLES),
      progress: z.string(),
      changes: z.string().optional(),
      answerChange: z.string().optional(),
    })
    .optional(),
  versionChanges: z
    .strictObject({
      deliverable: z.enum(REVIEWABLE_DELIVERABLES),
      diff: z.string(),
      requested: z.string().optional(),
    })
    .optional(),
  framing: z
    .strictObject({
      deliverable: z.enum(REVIEWABLE_DELIVERABLES),
      state: z.string(),
      items: z.array(z.strictObject({ kind: z.string(), open: z.string() })).optional(),
      app: z.string().optional(),
    })
    .optional(),
  seed: seed.optional(),
  privacy: z
    .object(
      { exportPerson: fn, erasePerson: fn, exportOrganization: fn },
      { error: "must be made with definePrivacy" },
    )
    .optional(),
});

const auth = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("oauth2"),
    authorizeUrl: z.url(),
    tokenUrl: z.url(),
    scopes: names,
    pkce: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("apiKey"),
    fields: z
      .array(z.object({ name: text, label: text, secret: z.boolean() }))
      .min(1, { error: "must list at least one field" }),
  }),
  z.object({ type: z.literal("none") }),
]);

const webhook = z.object({
  id: z.string(),
  summary: text,
  payload: zodSchema,
  verify: z.enum(["hmac-sha256", "none"]),
  handle: fn,
});

const positive = z.int().positive().optional();

export const connectorShape = z.strictObject({
  kind: made("connector", "defineConnector"),
  id: z.string(),
  name: text,
  auth,
  permissions: names,
  operations: z.array(operation),
  webhooks: z.array(webhook).optional(),
  limits: z
    .strictObject({ requestsPerMinute: positive, concurrency: positive, retries: positive })
    .optional(),
});

export type ModuleShape = z.output<typeof moduleShape>;
export type ConnectorShape = z.output<typeof connectorShape>;

/** `Module tickets: operations[0].effect: Invalid option…` */
export function shapeIssues(owner: string, error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path
      .map((key, index) =>
        typeof key === "number" ? `[${key}]` : `${index === 0 ? "" : "."}${String(key)}`,
      )
      .join("");
    return path === "" ? `${owner}: ${issue.message}` : `${owner}: ${path}: ${issue.message}`;
  });
}
