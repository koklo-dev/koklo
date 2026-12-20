import { runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { getIdea } from "../src/operations/get.ts";
import { publishIdea } from "../src/operations/publish.ts";
import { contextWithSpec, PROJECT } from "./context.ts";

const page = (id: string, contentMd: string, over: Record<string, unknown> = {}) => ({
  id,
  title: id,
  status: contentMd === "" ? "empty" : "draft",
  required: id === "besoin",
  origin: "user",
  updatedAt: "2026-02-01",
  contributors: [],
  contentMd,
  ...over,
});

const written = {
  besoin: page("besoin", "Réserver en ligne."),
  "pour-qui": page("pour-qui", "Les clientes."),
  objectifs: page("objectifs", "Moins de rendez-vous manqués."),
  perimetre: page("perimetre", "Pas de boutique."),
  concurrence: page("concurrence", "Deux salons voisins.", { dismissed: true }),
};

describe("idea.publish", () => {
  it("is a write of its own permission, which the people who write the idea do not all hold", () => {
    expect(publishIdea.permission).toBe("idea.publish");
    expect(publishIdea.effect).toBe("write");
  });

  it("refuses an empty need and writes nothing", async () => {
    const empties: Record<string, Record<string, unknown>>[] = [
      {},
      { besoin: page("besoin", "  \n") },
    ];
    for (const pages of empties) {
      const emitted: string[] = [];
      const { ctx, writes } = contextWithSpec(pages, {
        emit: async (name) => void emitted.push(name),
      });
      await expect(runOperation(publishIdea, { projectId: PROJECT }, ctx)).rejects.toMatchObject({
        code: "INVALID",
        messageKey: "idea.error.needRequired",
      });
      expect(writes).toEqual([]);
      expect(emitted).toEqual([]);
    }
  });

  it("freezes the kept pages as version 1, emits idea.published and logs it", async () => {
    const events: [string, unknown][] = [];
    const { ctx, writes } = contextWithSpec(written, {
      emit: async (name, payload) => void events.push([name, payload]),
    });
    const out = await runOperation(publishIdea, { projectId: PROJECT }, ctx);
    expect(out.version).toBe(1);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      op: "create",
      kind: "idea-version",
      data: { number: 1, publishedAt: out.publishedAt },
    });
    // The dismissed page is left out; the scope is kept for the team.
    const frozen = (writes[0] as unknown as { data: { pages: { id: string }[] } }).data.pages;
    expect(frozen.map((p) => p.id)).toEqual(["besoin", "pour-qui", "objectifs", "perimetre"]);
    expect(events).toEqual([["idea.published", { projectId: PROJECT, version: 1 }]]);
    expect(publishIdea.log?.({ input: { projectId: PROJECT }, output: out })).toMatchObject({
      key: "idea.log.published",
      params: { version: "1" },
    });
  });

  it("refuses to publish twice, and when two people publish at once", async () => {
    const { ctx } = contextWithSpec(written, { emit: async () => undefined });
    await runOperation(publishIdea, { projectId: PROJECT }, ctx);
    await expect(runOperation(publishIdea, { projectId: PROJECT }, ctx)).rejects.toMatchObject({
      code: "CONFLICT",
      messageKey: "idea.error.alreadyPublished",
    });
    // Someone created version 1 between the check and the write.
    const race = contextWithSpec(written, { emit: async () => undefined });
    const list = race.ctx.spec.list;
    race.ctx.spec.list = async (kind) => (kind === "idea-version" ? [] : list(kind));
    await runOperation(publishIdea, { projectId: PROJECT }, race.ctx);
    await expect(runOperation(publishIdea, { projectId: PROJECT }, race.ctx)).rejects.toMatchObject(
      { messageKey: "idea.error.alreadyPublished" },
    );
  });

  it("maps the database's unique violation, also wrapped by the driver, to the same answer", async () => {
    const { ctx } = contextWithSpec(written, { emit: async () => undefined });
    const violation = Object.assign(new Error("duplicate key"), { code: "23505" });
    ctx.spec.write = () => Promise.reject(new Error("failed query", { cause: violation }));
    await expect(runOperation(publishIdea, { projectId: PROJECT }, ctx)).rejects.toMatchObject({
      code: "CONFLICT",
      messageKey: "idea.error.alreadyPublished",
    });
    ctx.spec.write = () => Promise.reject(new Error("disk full"));
    await expect(runOperation(publishIdea, { projectId: PROJECT }, ctx)).rejects.toThrow(
      "disk full",
    );
  });
});

describe("idea.get on the client side (KO-203)", () => {
  const frozen = {
    number: 1,
    publishedAt: "2026-02-02T10:00:00.000Z",
    pages: [
      { id: "besoin", version: 3, contentMd: "Réserver en ligne." },
      { id: "pour-qui", version: 2, contentMd: "Les clientes." },
      { id: "perimetre", version: 1, contentMd: "Pas de boutique." },
      { id: "concurrence", version: 1, contentMd: "Deux salons voisins." },
    ],
  };
  const live = { ...written, besoin: page("besoin", "Texte modifié après la publication.") };
  const client = (can: (permission: string) => boolean) => ({ can });

  it("gives the client nothing before the publication, whatever the pages hold", async () => {
    const { ctx } = contextWithSpec(
      live,
      client((permission) => !["idea.write", "idea.publish"].includes(permission)),
    );
    const out = await runOperation(getIdea, { projectId: PROJECT }, ctx);
    expect(out).toEqual({ pages: [], canWrite: false, canPublish: false, published: null });
  });

  it("gives the client the frozen need, audience and goals, never the scope nor the competition", async () => {
    const { ctx } = contextWithSpec(live, {
      versions: [frozen],
      can: (permission) => permission !== "idea.write",
    });
    const out = await runOperation(getIdea, { projectId: PROJECT }, ctx);
    expect(out.published).toEqual({ version: 1, publishedAt: frozen.publishedAt });
    expect(out.pages.map((p) => [p.id, p.contentMd])).toEqual([
      ["besoin", "Réserver en ligne."],
      ["pour-qui", "Les clientes."],
    ]);
    const everything = JSON.stringify(out);
    expect(everything).not.toContain("boutique");
    expect(everything).not.toContain("voisins");
    expect(everything).not.toContain("modifié");
  });

  it("tells who may publish: the writers who hold idea.publish, not a Designer", async () => {
    const designer = contextWithSpec(live, { can: (permission) => permission !== "idea.publish" });
    expect(await runOperation(getIdea, { projectId: PROJECT }, designer.ctx)).toMatchObject({
      canWrite: true,
      canPublish: false,
    });
    const owner = contextWithSpec(live);
    expect(await runOperation(getIdea, { projectId: PROJECT }, owner.ctx)).toMatchObject({
      canWrite: true,
      canPublish: true,
    });
  });

  it("gives the team all five pages, as they are now, with the published version", async () => {
    const { ctx } = contextWithSpec(live, { versions: [frozen] });
    const out = await runOperation(getIdea, { projectId: PROJECT }, ctx);
    expect(out.canWrite).toBe(true);
    expect(out.pages.map((p) => p.id)).toHaveLength(5);
    expect(out.pages[0]?.contentMd).toBe("Texte modifié après la publication.");
    expect(out.published?.version).toBe(1);
  });
});
