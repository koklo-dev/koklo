import { runOperation, withAgent } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { fitSources, MAX_SOURCE_CHARS, proposePages } from "../src/operations/propose.ts";
import { updatePage } from "../src/operations/update.ts";
import { contextWithSpec, PROJECT } from "./context.ts";

const page = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: id,
  status: "draft",
  required: id === "besoin",
  origin: "user",
  updatedAt: "2026-02-01",
  contributors: [],
  contentMd: "",
  ...over,
});

const item = (title: string, body = `Texte ${title}`) => ({ title, body, why: "Parce que" });

function agentReturning(items: ReturnType<typeof item>[]) {
  const seen: { sources?: readonly string[] | undefined }[] = [];
  const agent = {
    propose: async (request: { sources?: readonly string[] | undefined }) => {
      seen.push(request);
      return {
        status: "proposal" as const,
        depth: "essential" as const,
        items,
        questions: [],
        leftOut: [],
        notices: [],
      };
    },
  };
  return { agent, seen };
}

describe("idea.propose", () => {
  it("is a proposal of the module: permission idea.write, accepting calls idea.updatePage", () => {
    expect(proposePages.id).toBe("idea.propose");
    expect(proposePages.permission).toBe("idea.write");
    expect(proposePages.effect).toBe("read");
  });

  it("refuses to run while the need is empty or missing", async () => {
    const { agent, seen } = agentReturning([]);
    const { ctx } = contextWithSpec();
    await expect(
      runOperation(proposePages, { projectId: PROJECT }, withAgent(ctx, agent)),
    ).rejects.toMatchObject({ messageKey: "idea.error.needRequired" });
    expect(seen).toEqual([]);
  });

  it("gives the need and the written pages to Koklo as sources, and keeps a card per missing page with the version to write over", async () => {
    const { agent, seen } = agentReturning([
      item("pour-qui"),
      item("Objectifs"),
      item("perimetre"),
    ]);
    const { ctx } = contextWithSpec({
      besoin: page("besoin", { contentMd: "Réserver en ligne." }),
      "pour-qui": page("pour-qui", { status: "empty" }),
      objectifs: page("objectifs", { contentMd: "Déjà écrit." }),
    });
    const out = await runOperation(proposePages, { projectId: PROJECT }, withAgent(ctx, agent));
    expect(seen[0]?.sources?.[0]).toContain("Réserver en ligne.");
    expect(seen[0]?.sources?.join("\n")).toContain(
      "Pages still missing: pour-qui, perimetre, concurrence",
    );
    // The page with text is not proposed again; the empty page already in the file is written over its version.
    expect(out.items.map((card) => card.key)).toEqual(["pour-qui", "perimetre"]);
    expect(out.items[0]?.accept.input).toMatchObject({
      page: "pour-qui",
      baseVersion: 1,
      proposedByKoklo: true,
    });
    expect(out.items[1]?.accept.input).toMatchObject({ page: "perimetre", baseVersion: null });
    expect(out.leftOut.map((entry) => entry.title)).toContain("Ce qui doit changer");
  });

  it("cuts what it hands to Koklo to fit the prompt budget, the need first", async () => {
    const { agent, seen } = agentReturning([item("pour-qui")]);
    const { ctx } = contextWithSpec({
      besoin: page("besoin", { contentMd: "N".repeat(50_000) }),
      objectifs: page("objectifs", { contentMd: "O".repeat(50_000) }),
      perimetre: page("perimetre", { contentMd: "P".repeat(50_000) }),
    });
    await runOperation(proposePages, { projectId: PROJECT }, withAgent(ctx, agent));
    const sources = seen[0]?.sources ?? [];
    const total = sources.reduce((sum, text) => sum + text.length, 0);
    expect(total).toBeLessThanOrEqual(MAX_SOURCE_CHARS + 500);
    expect(sources[0]).toContain("N".repeat(1000));
    expect(sources[0]).toContain("cut");
    expect(sources.join("\n")).toContain("Pages still missing: pour-qui");
    expect(fitSources(["short", "also short"])).toEqual(["short", "also short"]);
  });

  it("proposes nothing for a dismissed page, and asks no model when nothing is missing", async () => {
    const { agent, seen } = agentReturning([item("concurrence")]);
    const written = (id: string) => page(id, { contentMd: "Texte" });
    const { ctx } = contextWithSpec({
      besoin: written("besoin"),
      "pour-qui": written("pour-qui"),
      objectifs: written("objectifs"),
      perimetre: page("perimetre", { status: "empty", dismissed: true }),
      concurrence: page("concurrence", { status: "empty", dismissed: true }),
    });
    const out = await runOperation(proposePages, { projectId: PROJECT }, withAgent(ctx, agent));
    expect(out.items).toEqual([]);
    expect(out.notices).toHaveLength(1);
    expect(seen).toEqual([]);
  });

  it("drops the need, a page it does not know and a second item for a page", async () => {
    const { agent } = agentReturning([
      item("besoin", "RÉÉCRIT"),
      item("Pour qui"),
      item("pour-qui", "Autre"),
      item("Tarifs"),
      item("concurrence", "  "),
    ]);
    const { ctx } = contextWithSpec({ besoin: page("besoin", { contentMd: "Le besoin." }) });
    const out = await runOperation(proposePages, { projectId: PROJECT }, withAgent(ctx, agent));
    expect(out.items.map((card) => [card.key, card.title])).toEqual([["pour-qui", "Pour qui"]]);
    expect(out.leftOut).toHaveLength(4);
  });
});

describe("idea.updatePage for a proposal kept by a person", () => {
  const saved = (proposedByKoklo: boolean) => ({
    projectId: PROJECT,
    page: "objectifs" as const,
    contentMd: "Moins d'oublis.",
    baseVersion: null,
    proposedByKoklo,
  });

  it("logs 'proposed by Koklo' for a kept proposal, and the ordinary line otherwise", async () => {
    const { ctx } = contextWithSpec();
    const kept = await runOperation(updatePage, saved(true), ctx);
    expect(updatePage.log?.({ input: saved(true), output: kept })).toMatchObject({
      key: "idea.log.pageProposed",
      params: { page: "objectifs" },
    });
    expect(updatePage.log?.({ input: saved(false), output: kept })).toMatchObject({
      key: "idea.log.pageSaved",
    });
  });

  it("never replaces text, the need or a dismissed page", async () => {
    const { ctx, writes } = contextWithSpec({
      besoin: page("besoin", { contentMd: "Le besoin." }),
      objectifs: page("objectifs", { contentMd: "Écrit par une personne." }),
      perimetre: page("perimetre", { status: "empty", dismissed: true }),
    });
    const attempt = (over: Record<string, unknown>) =>
      runOperation(updatePage, { ...saved(true), baseVersion: 1, ...over } as never, ctx);
    await expect(attempt({})).rejects.toMatchObject({ messageKey: "idea.error.pageNotEmpty" });
    await expect(attempt({ page: "besoin" })).rejects.toMatchObject({
      messageKey: "idea.error.proposalPage",
    });
    await expect(attempt({ page: "perimetre" })).rejects.toMatchObject({
      messageKey: "idea.error.proposalPage",
    });
    await expect(attempt({ page: "concurrence", contentMd: " " })).rejects.toMatchObject({
      messageKey: "idea.error.proposalPage",
    });
    expect(writes).toEqual([]);
  });
});
