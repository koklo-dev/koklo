import { CORE_PERMISSIONS, runOperation, validateModules } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { moduleTemplate } from "../koklo.module.ts";
import { checkTitle } from "../src/operations/check-title.ts";
import { context, PROJECT } from "./context.ts";

describe("module-template operations", () => {
  it("has a valid manifest", () => {
    const validated = validateModules([moduleTemplate], { corePermissions: CORE_PERMISSIONS });
    expect(validated.operations.map((op) => op.id)).toEqual(["module-template.checkTitle"]);
  });

  it("says what it holds about a person: nothing yet (KO-027)", async () => {
    const ctx = { organizationId: "org", db: context("fr-FR").db, log: context("fr-FR").log };
    const person = { userId: "lea", email: "lea@example.com", name: "Léa" };
    expect(await moduleTemplate.privacy.exportPerson({ person, ctx })).toEqual({});
    await expect(moduleTemplate.privacy.erasePerson({ person, ctx })).resolves.toBeUndefined();
    expect(await moduleTemplate.privacy.exportOrganization({ ctx })).toEqual({});
  });

  it("checks a title in the reader's language", async () => {
    const input = { projectId: PROJECT, title: "  Rappeler   la cliente " };
    expect(await runOperation(checkTitle, input, context("fr-FR"))).toEqual({
      title: "Rappeler la cliente",
      valid: true,
      hint: "Le titre convient.",
    });
    expect((await runOperation(checkTitle, input, context("en-GB"))).hint).toBe(
      "The title is fine.",
    );
  });

  it("says what is wrong with a title", async () => {
    const empty = await runOperation(checkTitle, { projectId: PROJECT, title: " " }, context("fr"));
    expect(empty).toMatchObject({ valid: false, hint: "Le titre est vide." });
    const long = { projectId: PROJECT, title: "a".repeat(121) };
    expect((await runOperation(checkTitle, long, context("en"))).hint).toBe(
      "The title is longer than 120 characters.",
    );
  });

  it("refuses an input that is not a project's", async () => {
    await expect(
      runOperation(checkTitle, { projectId: "nope", title: "Titre" }, context("fr-FR")),
    ).rejects.toMatchObject({ code: "INVALID", messageKey: "kit.error.invalidInput" });
  });
});
