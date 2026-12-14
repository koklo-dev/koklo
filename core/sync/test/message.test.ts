import { describe, expect, it } from "vitest";
import { changesOfCommit, commitMessage } from "../src/message.ts";

const project = "0b9b6c0e-6a43-4d8e-9a55-2d1d1e6f2a10";
const change = (id: number, key: string, name: string) => ({
  id,
  kind: "feature",
  key,
  op: "upsert" as const,
  authorName: name,
  authorEmail: `${name.toLowerCase()}@example.com`,
});

describe("message de commit groupé", () => {
  it("résume, trace la plage et crédite chaque auteur une fois", () => {
    const message = commitMessage(project, [
      change(4, "F-001", "Alice"),
      change(9, "F-002", "Bob"),
      change(12, "F-001", "Alice"),
    ]);
    expect(message.split("\n")[0]).toBe("spec: 2 éléments, 3 modifications");
    expect(message).toContain(`Koklo-Changes: ${project}:4-12`);
    expect(message.match(/Co-authored-by/g)).toHaveLength(2);
    expect(changesOfCommit(project, message)).toEqual({ from: 4, to: 12 });
  });
  it("ignore le trailer d'un autre projet", () => {
    const message = commitMessage(project, [change(1, "F-001", "Alice")]);
    expect(changesOfCommit("11111111-1111-1111-1111-111111111111", message)).toBeUndefined();
  });
});
