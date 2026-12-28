import { runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { dismissPage, restorePage } from "../src/operations/dismiss.ts";
import { getIdea } from "../src/operations/get.ts";
import { updatePage } from "../src/operations/update.ts";
import { contextWithSpec, PROJECT } from "./context.ts";

const stored = (over: Record<string, unknown> = {}) => ({
  id: "pour-qui",
  title: "Pour qui",
  status: "draft",
  required: false,
  origin: "template",
  updatedAt: "2026-02-01",
  contributors: ["Awa"],
  contentMd: "Les clientes.",
  ...over,
});

describe("idea.updatePage", () => {
  it("writes with the idea's own permission, as a write with a log entry", () => {
    for (const op of [updatePage, dismissPage, restorePage]) {
      expect(op.permission).toBe("idea.write");
      expect(op.effect).toBe("write");
    }
  });

  it("creates a page nobody wrote, from the template page, as the person's own", async () => {
    const { ctx, writes } = contextWithSpec();
    const out = await runOperation(
      updatePage,
      { projectId: PROJECT, page: "objectifs", contentMd: "Moins d'oublis.", baseVersion: null },
      ctx,
    );
    expect(out.page).toMatchObject({
      id: "objectifs",
      status: "draft",
      version: 1,
      required: false,
    });
    expect(writes).toMatchObject([
      {
        op: "create",
        kind: "idea-page",
        data: {
          id: "objectifs",
          title: "Ce qui doit changer",
          origin: "user",
          required: false,
          contentMd: "Moins d'oublis.",
        },
      },
    ]);
  });

  it("updates a stored page on the version the person saw, keeping what the file holds", async () => {
    const { ctx, writes } = contextWithSpec({ "pour-qui": stored() });
    const out = await runOperation(
      updatePage,
      {
        projectId: PROJECT,
        page: "pour-qui",
        contentMd: "Les clientes et leurs enfants.",
        baseVersion: 1,
      },
      ctx,
    );
    expect(out.page).toMatchObject({ version: 2, status: "draft", dismissed: false });
    expect(writes[0]).toMatchObject({
      op: "update",
      key: "pour-qui",
      baseVersion: 1,
      data: { contributors: ["Awa"], origin: "user", contentMd: "Les clientes et leurs enfants." },
    });
    // Emptying the page says so; an agent's page keeps its origin.
    const again = contextWithSpec({ "pour-qui": stored({ origin: "agent" }) });
    const emptied = await runOperation(
      updatePage,
      { projectId: PROJECT, page: "pour-qui", contentMd: "  \n", baseVersion: 1 },
      again.ctx,
    );
    expect(emptied.page.status).toBe("empty");
    expect(again.writes[0]).toMatchObject({ data: { origin: "agent", status: "empty" } });
  });

  it("refuses a save made on an old version, or on a page that was written meanwhile", async () => {
    const { ctx } = contextWithSpec({ "pour-qui": stored() });
    const base = { projectId: PROJECT, page: "pour-qui" as const, contentMd: "Autre texte" };
    await runOperation(updatePage, { ...base, baseVersion: 1 }, ctx);
    for (const baseVersion of [1, null]) {
      const input = { ...base, contentMd: "Un troisième texte", baseVersion };
      await expect(runOperation(updatePage, input, ctx)).rejects.toMatchObject({
        code: "CONFLICT",
        messageKey: "kit.error.editedMeanwhile",
        params: { version: 2 },
      });
    }
    await expect(
      runOperation(updatePage, { ...base, page: "perimetre", baseVersion: 3 }, ctx),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("writes nothing, and keeps no version, when the text is the stored one", async () => {
    const { ctx, writes } = contextWithSpec({ "pour-qui": stored({ contentMd: "Même texte" }) });
    const same = { projectId: PROJECT, page: "pour-qui" as const, contentMd: "Même texte" };
    // Whatever version the caller saw, it catches up with the current one and nothing is saved or logged.
    for (const baseVersion of [1, null]) {
      const out = await runOperation(updatePage, { ...same, baseVersion }, ctx);
      expect(out).toMatchObject({ changed: false, page: { version: 1, contentMd: "Même texte" } });
      expect(updatePage.log?.({ input: { ...same, baseVersion }, output: out })).toBeNull();
    }
    expect(writes).toEqual([]);
    expect(updatePage.logWindowMinutes).toBe(10);
  });

  it("refuses a text beyond what a page keeps", async () => {
    await expect(
      runOperation(
        updatePage,
        { projectId: PROJECT, page: "besoin", contentMd: "x".repeat(50_001), baseVersion: null },
        contextWithSpec().ctx,
      ),
    ).rejects.toMatchObject({ code: "INVALID" });
  });

  it("logs the save with the page's name, in both languages", () => {
    const log = updatePage.log?.({
      input: { projectId: PROJECT, page: "pour-qui", contentMd: "", baseVersion: null },
      output: { page: {} as never, changed: true },
    });
    expect(log).toEqual({ key: "idea.log.pageSaved", params: { page: "pourQui" } });
  });
});

describe("idea.dismissPage and idea.restorePage", () => {
  const input = (page: "besoin" | "pour-qui") => ({ projectId: PROJECT, page });

  it("never dismisses the need", async () => {
    await expect(
      runOperation(dismissPage, input("besoin"), contextWithSpec().ctx),
    ).rejects.toMatchObject({ code: "INVALID", messageKey: "idea.error.requiredPage" });
  });

  it("sets a stored page aside and restores it with its text, without touching the rest", async () => {
    const { ctx, writes } = contextWithSpec({ "pour-qui": stored() });
    const dismissed = await runOperation(dismissPage, input("pour-qui"), ctx);
    expect(dismissed).toMatchObject({
      changed: true,
      page: { dismissed: true, contentMd: "Les clientes.", version: 2, status: "draft" },
    });
    expect(writes[0]).toMatchObject({ op: "update", baseVersion: 1, data: { dismissed: true } });
    const restored = await runOperation(restorePage, input("pour-qui"), ctx);
    expect(restored).toMatchObject({ changed: true, page: { dismissed: false, version: 3 } });
    expect(writes[1]).not.toHaveProperty("data.dismissed");
    expect(writes[1]).toMatchObject({
      data: { contentMd: "Les clientes.", contributors: ["Awa"] },
    });
  });

  it("changes nothing, and logs nothing, when the page is already as asked", async () => {
    const { ctx, writes } = contextWithSpec({ "pour-qui": stored({ dismissed: true }) });
    const again = await runOperation(dismissPage, input("pour-qui"), ctx);
    expect(again).toMatchObject({ changed: false, page: { dismissed: true, version: 1 } });
    const never = await runOperation(restorePage, input("pour-qui"), contextWithSpec().ctx);
    expect(never).toMatchObject({ changed: false, page: { dismissed: false, version: null } });
    expect(writes).toEqual([]);
    expect(dismissPage.log?.({ input: input("pour-qui"), output: again })).toBeNull();
    expect(
      restorePage.log?.({ input: input("pour-qui"), output: { ...again, changed: true } }),
    ).toEqual({ key: "idea.log.pageRestored", params: { page: "pourQui" } });
  });

  it("sets aside a page nobody wrote, as an empty template page", async () => {
    const { ctx, writes } = contextWithSpec();
    const out = await runOperation(dismissPage, input("pour-qui"), ctx);
    expect(out).toMatchObject({
      changed: true,
      page: { dismissed: true, status: "empty", version: 1 },
    });
    expect(writes[0]).toMatchObject({ op: "create", data: { id: "pour-qui", dismissed: true } });
  });

  it("gives idea.get the dismissed flag, so the client side can leave the page out", async () => {
    const { ctx } = contextWithSpec({ "pour-qui": stored({ dismissed: true }) });
    const { pages } = await runOperation(getIdea, { projectId: PROJECT }, ctx);
    expect(pages.map((page) => [page.id, page.dismissed])).toEqual([
      ["besoin", false],
      ["pour-qui", true],
      ["objectifs", false],
      ["perimetre", false],
      ["concurrence", false],
    ]);
  });
});
