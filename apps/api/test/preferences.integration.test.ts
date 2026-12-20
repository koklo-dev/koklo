import { coreActivity, coreSpaceModules, type Database, organizations, users } from "@koklo/db";
import {
  createTranslator,
  defineModule,
  defineOperation,
  kitMessages,
  productSpace,
  TIME_ZONE_HEADER,
  z,
} from "@koklo/kit";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { agentSessionOf } from "../src/agents/tokens.ts";
import { operationDoorsOf } from "../src/app.ts";
import type { Actor, ApiDeps } from "../src/deps.ts";
import { loadModules } from "../src/modules.ts";
import { copyCreatorPreferences } from "../src/preferences.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, type Harness, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * A person's language and time zone on the three doors (ADR 0007, KO-022): saved by her, else her organization's
 * defaults, else what the request says, then `en` and `UTC`; detected values are used, never saved.
 */

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterAll(async () => {
  await pool?.end();
});

/** A test-only module whose operation answers with the context it got. */
const now = defineOperation({
  id: "clock.now",
  summary: "Tells the caller's locale and time zone.",
  permission: "clock.read",
  input: z.object({ spaceId: z.uuid() }),
  output: z.object({ locale: z.string(), timeZone: z.string() }),
  effect: "read",
  run: async ({ ctx }) => ({ locale: ctx.locale, timeZone: ctx.timeZone }),
});
const clock = defineModule({
  id: "clock",
  name: "Clock",
  color: "#0ea5e9",
  spaces: ["product"],
  permissions: ["clock.read"],
  migrations: new URL("./clock-migrations/", import.meta.url),
  operations: [now],
});
const modules = loadModules([clock]);

const people: Record<string, Actor> = {};
const browser = { "accept-language": "en-US,en;q=0.9", [TIME_ZONE_HEADER]: "America/Toronto" };

/** Atelier Lune, with no defaults yet: Awa (Owner), Léa (Designer). The clock is enabled in the Product space. */
async function world() {
  await seedMember(db, { id: "awa", name: "Awa" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "designer" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "awa");
  await grantLegacyRole(db, { organizationId: "lune", userId: "awa", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lune", userId: "lea", role: "designer" });
  await db
    .insert(coreSpaceModules)
    .values({ spaceId: product.id, moduleId: "clock", organizationId: "lune" });
  for (const id of ["awa", "lea"]) {
    people[id] = {
      id,
      name: id,
      email: `${id}@example.com`,
      image: null,
      organizationId: "lune",
      role: null,
    };
  }
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    modules,
  });
  return { h, spaceId: product.id };
}

/** A call on the screen door; the body is oRPC's: `{ json }` on success, the error's under `json` too. */
async function screen(
  h: Harness,
  user: string,
  operation: string,
  input: unknown,
  headers: Record<string, string> = {},
) {
  const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation}`, {
    method: "POST",
    headers: { "x-test-user": user, "content-type": "application/json", ...headers },
    body: JSON.stringify({ json: input }),
  });
  const body = (await response.json()) as { json: Record<string, unknown> };
  return { status: response.status, json: body.json };
}

const saved = async (id: string) => {
  const [row] = await db
    .select({ locale: users.locale, formatRegion: users.formatRegion, timeZone: users.timeZone })
    .from(users)
    .where(eq(users.id, id));
  return row;
};

const setDefaults = (locale: string, timeZone: string) =>
  db
    .update(organizations)
    .set({ defaultLocale: locale, defaultTimeZone: timeZone })
    .where(eq(organizations.id, "lune"));

describe("a person's language and time zone (KO-022)", () => {
  it("uses the browser's until the person confirms, and saves nothing", async () => {
    const { h, spaceId } = await world();
    const { json } = await screen(h, "lea", "clock/now", { spaceId }, browser);
    expect(json).toEqual({ locale: "en-US", timeZone: "America/Toronto" });
    expect(await saved("lea")).toEqual({ locale: null, formatRegion: null, timeZone: null });
    // Nothing said at all: `en` and `UTC`.
    expect((await screen(h, "lea", "clock/now", { spaceId })).json).toEqual({
      locale: "en",
      timeZone: "UTC",
    });
  });

  it("uses the organization's time zone for Léa, who has set none", async () => {
    const { h, spaceId } = await world();
    await setDefaults("fr-FR", "Africa/Lome");
    const { json } = await screen(h, "lea", "clock/now", { spaceId }, browser);
    expect(json).toEqual({ locale: "fr-FR", timeZone: "Africa/Lome" });
  });

  it("refuses the time zone Mars/Olympus with INVALID", async () => {
    const { h } = await world();
    const input = { locale: "fr-FR", timeZone: "Mars/Olympus" };
    const refused = await screen(h, "lea", "account/setPreferences", input);
    expect(refused.status).toBe(400);
    expect(refused.json).toMatchObject({
      code: "BAD_REQUEST",
      data: { key: "kit.error.invalidInput" },
    });
    const tools = operationDoorsOf({ db } as ApiDeps, {
      authHandler: async () => new Response(null, { status: 204 }),
      authSecret: "unused",
      publicUrl: PUBLIC_URL,
      loginMethods: { github: false, magicLink: false },
      modules,
    }).agentTools({ userId: "lea", organizationId: "lune", request: null });
    const output = await tools.account_setPreferences?.execute?.(input, {
      toolCallId: "call-1",
      messages: [],
      context: {},
    });
    expect(output).toMatchObject({ status: "error", error: { code: "INVALID" } });
    expect(await saved("lea")).toEqual({ locale: null, formatRegion: null, timeZone: null });
  });

  it("saves the person's choice, which wins from the next call on, and logs it", async () => {
    const { h, spaceId } = await world();
    await setDefaults("fr-FR", "Africa/Lome");
    const input = { locale: "en-ca", timeZone: "America/Toronto", formatRegion: "fr" };
    const { json } = await screen(h, "lea", "account/setPreferences", input);
    expect(json).toEqual({
      locale: "en-CA",
      timeZone: "America/Toronto",
      timeZoneAutomatic: true,
      formatRegion: "FR",
    });
    expect(await saved("lea")).toMatchObject({ locale: "en-CA", timeZone: "America/Toronto" });
    // The format region replaces the locale's region: English, formats of France.
    expect((await screen(h, "lea", "clock/now", { spaceId })).json).toEqual({
      locale: "en-FR",
      timeZone: "America/Toronto",
    });
    // Without formatRegion, the one saved stays; null removes it.
    await screen(h, "lea", "account/setPreferences", { locale: "en-CA", timeZone: "Europe/Paris" });
    expect(await saved("lea")).toMatchObject({ formatRegion: "FR", timeZone: "Europe/Paris" });
    await screen(h, "lea", "account/setPreferences", { ...input, formatRegion: null });
    expect(await saved("lea")).toMatchObject({ formatRegion: null });
    const [entry] = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "account.setPreferences"));
    expect(entry).toMatchObject({
      messageKey: "kit.log.preferencesSet",
      messageParams: { locale: "en-CA", timeZone: "America/Toronto" },
      userId: "lea",
      door: "screen",
    });
  });

  it("tells in me.get what she confirmed, never what the browser said (the onboarding step, KO-110)", async () => {
    const { h } = await world();
    await setDefaults("fr-FR", "Africa/Lome");
    // The request says English and Toronto, her organization French and Lomé: neither is hers until she confirms.
    const before = await screen(h, "lea", "me/get", {}, browser);
    expect(before.json).toMatchObject({
      preferences: { locale: null, timeZone: null, formatRegion: null },
    });
    await screen(h, "lea", "account/setPreferences", {
      locale: "fr-FR",
      timeZone: "Europe/Paris",
      formatRegion: "FR",
    });
    expect((await screen(h, "lea", "me/get", {}, browser)).json).toMatchObject({
      preferences: { locale: "fr-FR", timeZone: "Europe/Paris", formatRegion: "FR" },
    });
    // Another person's stay empty.
    expect((await screen(h, "awa", "me/get", {}, browser)).json).toMatchObject({
      preferences: { locale: null, timeZone: null, formatRegion: null },
    });
  });

  it("lets Owner and Admin set the organization's defaults, and nobody else", async () => {
    const { h, spaceId } = await world();
    const input = { defaultLocale: "fr-TG", defaultTimeZone: "Africa/Lome" };
    const refused = await screen(h, "lea", "organization/setDefaults", input, {
      "accept-language": "en",
    });
    expect(refused.json).toMatchObject({
      code: "FORBIDDEN",
      data: { key: "kit.error.permissionHeldBy", params: { roles: "Owner and Admin" } },
    });
    expect((await screen(h, "awa", "organization/setDefaults", input)).json).toEqual(input);
    expect((await screen(h, "lea", "clock/now", { spaceId }, browser)).json).toEqual({
      locale: "fr-TG",
      timeZone: "Africa/Lome",
    });
    const [entry] = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "organization.setDefaults"));
    expect(entry).toMatchObject({
      messageKey: "kit.log.organizationDefaultsSet",
      messageParams: { locale: "fr-TG", timeZone: "Africa/Lome" },
      userId: "awa",
    });
    const t = createTranslator([kitMessages]).forLocale("fr-FR");
    expect(t(entry?.messageKey ?? "", entry?.messageParams)).toBe(
      "Langue et fuseau horaire par défaut de l'organisation : fr-TG, Africa/Lome",
    );
  });

  it("gives an agent with a token, and the Koklo agent, their person's values", async () => {
    const { h, spaceId } = await world();
    await setDefaults("fr-FR", "Africa/Lome");
    await screen(h, "awa", "account/setPreferences", {
      locale: "en-CA",
      timeZone: "America/Toronto",
      timeZoneAutomatic: false,
    });
    const created = await screen(h, "awa", "agents/createToken", { name: "Claude Code" });
    const token = created.json.token as string;
    const request = new Request(`${PUBLIC_URL}/mcp`, {
      headers: {
        authorization: `Bearer ${token}`,
        "accept-language": "de-DE",
        [TIME_ZONE_HEADER]: "Asia/Tokyo",
      },
    });
    expect(await agentSessionOf(db)(request)).toMatchObject({
      actor: { kind: "agent", userId: "awa" },
      locale: "en-CA",
      timeZone: "America/Toronto",
    });
    // Léa has set nothing: her agent gets her organization's defaults, not its own headers.
    const lea = operationDoorsOf({ db } as ApiDeps, {
      authHandler: async () => new Response(null, { status: 204 }),
      authSecret: "unused",
      publicUrl: PUBLIC_URL,
      loginMethods: { github: false, magicLink: false },
      modules,
    }).agentTools({
      userId: "lea",
      organizationId: "lune",
      request: { locale: "en-US", timeZone: "Asia/Tokyo" },
    });
    const output = await lea.clock_now?.execute?.(
      { spaceId },
      { toolCallId: "c", messages: [], context: {} },
    );
    expect(output).toMatchObject({
      status: "done",
      output: { locale: "fr-FR", timeZone: "Africa/Lome" },
    });
  });

  it("accepts Asia/Kolkata, and stores the zone under its canonical name", async () => {
    const { h } = await world();
    const accepted = await screen(h, "lea", "account/setPreferences", {
      locale: "en-IN",
      timeZone: "Asia/Kolkata",
    });
    expect(accepted.status).toBe(200);
    const canonical = new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata" }).resolvedOptions()
      .timeZone;
    expect(accepted.json).toMatchObject({ timeZone: canonical });
    expect(await saved("lea")).toMatchObject({ timeZone: canonical });
  });

  it("follows the browser's time zone while automatic is on, and keeps the chosen one when off", async () => {
    const { h, spaceId } = await world();
    const zoneOf = async (headers: Record<string, string>) =>
      (await screen(h, "lea", "clock/now", { spaceId }, headers)).json.timeZone;
    const tokyo = { [TIME_ZONE_HEADER]: "Asia/Tokyo" };
    // Absent means on: the browser's zone wins, the saved one serves when no browser tells.
    const on = await screen(h, "lea", "account/setPreferences", {
      locale: "fr-FR",
      timeZone: "Africa/Lome",
    });
    expect(on.json).toMatchObject({ timeZoneAutomatic: true });
    expect(await zoneOf(tokyo)).toBe("Asia/Tokyo");
    expect(await zoneOf({})).toBe("Africa/Lome");
    const off = await screen(h, "lea", "account/setPreferences", {
      locale: "fr-FR",
      timeZone: "Africa/Lome",
      timeZoneAutomatic: false,
    });
    expect(off.json).toMatchObject({ timeZoneAutomatic: false });
    expect(await zoneOf(tokyo)).toBe("Africa/Lome");
    // me.get tells which one she chose.
    expect((await screen(h, "lea", "me/get", {}, tokyo)).json).toMatchObject({
      preferences: { timeZone: "Africa/Lome", timeZoneAutomatic: false },
    });
    // The same on the agent door.
    const tools = operationDoorsOf({ db } as ApiDeps, {
      authHandler: async () => new Response(null, { status: 204 }),
      authSecret: "unused",
      publicUrl: PUBLIC_URL,
      loginMethods: { github: false, magicLink: false },
      modules,
    }).agentTools({
      userId: "lea",
      organizationId: "lune",
      request: { locale: "fr-FR", timeZone: "Asia/Tokyo" },
    });
    const kept = await tools.clock_now?.execute?.(
      { spaceId },
      { toolCallId: "c", messages: [], context: {} },
    );
    expect(kept).toMatchObject({ output: { timeZone: "Africa/Lome" } });
  });

  it("copies the creator's confirmed values into a new organization's defaults", async () => {
    await seedMember(db, { id: "awa", name: "Awa" }, { id: "lune", role: "owner" });
    await copyCreatorPreferences(db, { id: "lune", creatorId: "awa" });
    const defaults = () =>
      db
        .select({ locale: organizations.defaultLocale, timeZone: organizations.defaultTimeZone })
        .from(organizations)
        .where(eq(organizations.id, "lune"));
    // Not confirmed yet: nothing is copied.
    expect(await defaults()).toEqual([{ locale: null, timeZone: null }]);
    await db
      .update(users)
      .set({ locale: "fr-FR", timeZone: "Africa/Lome" })
      .where(eq(users.id, "awa"));
    await copyCreatorPreferences(db, { id: "lune", creatorId: "awa" });
    expect(await defaults()).toEqual([{ locale: "fr-FR", timeZone: "Africa/Lome" }]);
  });
});
