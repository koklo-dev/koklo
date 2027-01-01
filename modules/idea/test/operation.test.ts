import { CORE_PERMISSIONS, type OperationContext, runOperation, validateModules } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { idea } from "../koklo.module.ts";
import { getIdea } from "../src/operations/get.ts";
import { context, PROJECT } from "./context.ts";

const withSpec = (items: Awaited<ReturnType<OperationContext["spec"]["list"]>>) => ({
  ...context("fr-FR"),
  spec: {
    list: () => Promise.resolve(items),
    keys: () => Promise.resolve([]),
    versions: () => Promise.resolve([]),
    evolutions: () => Promise.resolve([]),
    snapshot: () => Promise.resolve([]),
    file: () => Promise.resolve(null),
    lock: () => Promise.resolve(),
    write: () => Promise.reject(new Error("not wired")),
  },
});

describe("idea operations", () => {
  it("has a valid manifest, with its page kind and amber tile on the journey page", () => {
    const validated = validateModules([idea], { corePermissions: CORE_PERMISSIONS });
    expect(validated.operations.map((op) => op.id)).toEqual([
      "idea.get",
      "idea.updatePage",
      "idea.dismissPage",
      "idea.restorePage",
      "idea.publish",
      "idea.propose",
      "idea.comment",
      "idea.replyComment",
      "idea.comments",
    ]);
    expect(idea.entities).toEqual([{ kind: "idea-page" }, { kind: "idea-version" }]);
    expect(Object.keys(idea.events)).toEqual(["idea.published"]);
    expect(idea.color).toBe("#f59e0b");
    expect(idea.apps[0]?.desktop).toEqual({ page: "journey", order: 1 });
    expect(idea.apps[0]?.sidebar.some((item) => "icon" in item)).toBe(false);
  });

  it("reads with idea.read", () => {
    expect(getIdea.permission).toBe("idea.read");
    expect(getIdea.effect).toBe("read");
  });

  it("says what it holds about a person: the comments table (KO-027)", async () => {
    const empty = {
      select: () => Promise.resolve([]),
      delete: () => Promise.resolve(0),
      update: () => Promise.resolve([]),
    };
    const ctx = {
      organizationId: "org",
      db: { ...context("fr-FR").db, ...empty },
      log: context("fr-FR").log,
    };
    const person = { userId: "lea", email: "lea@example.com", name: "Léa" };
    expect(await idea.privacy.exportPerson({ person, ctx })).toEqual({});
    await expect(idea.privacy.erasePerson({ person, ctx })).resolves.toBeUndefined();
    expect(await idea.privacy.exportOrganization({ ctx })).toEqual({ comments: [] });
  });

  it("gives five empty pages for a new project", async () => {
    const out = await runOperation(getIdea, { projectId: PROJECT }, withSpec([]));
    expect(out.pages.map((page) => page.id)).toEqual([
      "besoin",
      "pour-qui",
      "objectifs",
      "perimetre",
      "concurrence",
    ]);
    expect(out.pages.every((page) => page.status === "empty" && page.contentMd === "")).toBe(true);
    expect(out.pages[0]?.required).toBe(true);
  });

  it("gives the text the spec holds for a page, and skips a malformed element", async () => {
    const out = await runOperation(
      getIdea,
      { projectId: PROJECT },
      withSpec([
        {
          key: "besoin",
          version: 2,
          data: { status: "draft", contentMd: "Le salon veut réserver." },
        },
        { key: "objectifs", version: 1, data: { nope: true } },
      ]),
    );
    expect(out.pages[0]).toMatchObject({
      status: "draft",
      version: 2,
      contentMd: "Le salon veut réserver.",
    });
    expect(out.pages[2]).toMatchObject({ status: "empty", version: null });
  });

  it("refuses an input that is not a project's", async () => {
    await expect(
      runOperation(getIdea, { projectId: "nope" }, context("fr-FR")),
    ).rejects.toMatchObject({ code: "INVALID", messageKey: "kit.error.invalidInput" });
  });
});
