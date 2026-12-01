import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPayload, type Scene, WorkerBench } from "./support/spec-write-bench.ts";

/**
 * TK-115j (recette staging) : un enregistrement relisait toute la spec chez le fournisseur, fichier par fichier (30 à
 * 45 s sur le projet de recette). Les lectures au SHA passent par le cache du worker (TK-114f) : seuls les fichiers
 * changés depuis la dernière lecture sont relus.
 */
let bench: WorkerBench;

beforeAll(async () => {
  bench = await WorkerBench.create();
  await bench.start();
}, 240_000);
afterAll(async () => {
  await bench?.dispose();
});

async function run(scene: Scene, specId: string, title: string) {
  const id = await bench.insertBatch(scene, {
    operations: [{ kind: "feature.create", specId, payload: createPayload(title) }],
  });
  await bench.enqueue(scene, id);
  return bench.settled(id);
}

const readPaths = () =>
  bench.spy.callsOf("readFile").map((call) => (call.request as { path: string }).path);

describe("lectures d'un lot (TK-115j)", () => {
  it("le lot suivant ne relit que ce qui a changé ; la tête reste lue chez le fournisseur", async () => {
    const scene = await bench.scene();
    expect((await run(scene, "F-001", "Une")).status).toBe("committed");
    expect((await run(scene, "F-002", "Deux")).status).toBe("committed");
    bench.spy.reset();

    expect((await run(scene, "F-003", "Trois")).status).toBe("committed");

    expect(readPaths()).toEqual(["features/F-002-deux.md"]);
    expect(bench.spy.callsOf("listFiles")).toHaveLength(1);
  });
});
