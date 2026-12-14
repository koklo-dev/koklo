import {
  activityMessageOf,
  createTranslator,
  kitMessages,
  type OperationContext,
  runOperation,
  validateModules,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { example, exampleMessages } from "../koklo.module.ts";
import { sayHello } from "../src/operations/say-hello.ts";
import { wave } from "../src/operations/wave.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const notWired = () => Promise.reject(new Error("not wired in this test"));
const noop = () => undefined;

function context(
  locale: string,
  emitted: { name: string; payload: unknown }[] = [],
): OperationContext {
  const db: OperationContext["db"] = {
    select: notWired,
    get: notWired,
    insert: notWired,
    update: notWired,
    delete: notWired,
    transaction: (work) => work(db),
    unscoped: () => db,
  };
  return {
    actor: { kind: "person", userId: "lea" },
    organizationId: "lune",
    spaceId: null,
    projectId: PROJECT,
    locale,
    t: createTranslator([kitMessages, exampleMessages]).forLocale(locale),
    db,
    call: notWired,
    emit: async (name, payload) => {
      emitted.push({ name, payload });
    },
    jobs: { enqueue: () => Promise.resolve(null) },
    storage: { put: notWired, get: notWired, delete: notWired, signedUrl: notWired },
    vault: { read: notWired, write: notWired, delete: notWired },
    mail: { send: notWired },
    log: { debug: noop, info: noop, warn: noop, error: noop },
  };
}

describe("example module", () => {
  it("has a valid manifest", () => {
    expect(validateModules([example]).operations.map((op) => op.id)).toEqual([
      "example.hello",
      "example.wave",
    ]);
  });

  it("says hello in the reader's language", async () => {
    const input = { projectId: PROJECT, name: " Léa " };
    expect(await runOperation(sayHello, input, context("fr-FR"))).toEqual({
      projectId: PROJECT,
      greeting: "Bonjour Léa !",
    });
    expect((await runOperation(sayHello, input, context("en-GB"))).greeting).toBe("Hello Léa!");
  });

  it("refuses an empty name", async () => {
    await expect(
      runOperation(sayHello, { projectId: PROJECT, name: " " }, context("fr-FR")),
    ).rejects.toMatchObject({ code: "INVALID", messageKey: "kit.error.invalidInput" });
  });

  it("emits example.waved and logs the wave with the name as a parameter", async () => {
    const emitted: { name: string; payload: unknown }[] = [];
    const input = { projectId: PROJECT, name: "Léa" };
    const output = await runOperation(wave, input, context("fr-FR", emitted));
    expect(output).toEqual({ waved: true });
    expect(emitted).toEqual([{ name: "example.waved", payload: input }]);
    expect(activityMessageOf(wave, input, output)).toEqual({
      key: "example.log.waved",
      params: { name: "Léa" },
    });
  });
});
