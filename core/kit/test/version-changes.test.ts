import { describe, expect, it } from "vitest";
import {
  type AnyOperation,
  clientChangeAnswerInput,
  defineModule,
  defineOperation,
  manifestIssues,
  versionDiffInput,
  versionDiffOutput,
  versionRequestsInput,
  versionRequestsOutput,
  z,
} from "../src/index.ts";

describe("a deliverable's part of the changes of a version (versionChanges, KO-607)", () => {
  const diffOf = (input: unknown, output: unknown, effect: "read" | "write" = "read") =>
    defineOperation({
      id: "spec.diff",
      summary: "What changes between two versions.",
      permission: "spec.read",
      effect,
      input: input as typeof versionDiffInput,
      output: output as typeof versionDiffOutput,
      run: async ({ input: asked }) => ({ from: asked.from, to: asked.to, changes: [] }),
      log: () => ({ key: "spec.log.diff" }),
    });
  const requestedOf = (input: unknown, output: unknown) =>
    defineOperation({
      id: "spec.requested",
      summary: "What the client asked for in a version.",
      permission: "spec.read",
      effect: "read",
      input: input as typeof versionRequestsInput,
      output: output as typeof versionRequestsOutput,
      run: async () => ({ requested: [] }),
    });
  const moduleWith = (operations: AnyOperation[], requested?: string) =>
    defineModule({
      id: "spec",
      name: "Spec",
      color: "#1e40af",
      spaces: ["product"],
      permissions: ["spec.read"],
      operations,
      versionChanges: {
        deliverable: "functional",
        diff: "spec.diff",
        ...(requested ? { requested } : {}),
      },
    });

  it("names reads of the module made with the Kit's schemas", () => {
    expect(
      manifestIssues([
        moduleWith(
          [
            diffOf(versionDiffInput, versionDiffOutput),
            requestedOf(versionRequestsInput, versionRequestsOutput),
          ],
          "spec.requested",
        ),
      ]),
    ).toEqual([]);
    expect(manifestIssues([moduleWith([])]).join()).toContain(
      "declares versionChanges with spec.diff, which is not one of its operations",
    );
    expect(
      manifestIssues([moduleWith([diffOf(z.object({}), versionDiffOutput)])]).join(),
    ).toContain("must be a read with versionDiffInput and versionDiffOutput");
    expect(
      manifestIssues([moduleWith([diffOf(versionDiffInput, versionDiffOutput, "write")])]).join(),
    ).toContain("must be a read with versionDiffInput");
    expect(
      manifestIssues([
        moduleWith(
          [
            diffOf(versionDiffInput, versionDiffOutput),
            requestedOf(versionRequestsInput, z.object({})),
          ],
          "spec.requested",
        ),
      ]).join(),
    ).toContain("must be a read with versionRequestsInput and versionRequestsOutput");
    expect(
      manifestIssues([
        moduleWith([diffOf(versionDiffInput, versionDiffOutput)], "spec.nothing"),
      ]).join(),
    ).toContain("declares versionChanges with spec.nothing");
  });

  it("lets an answer to the client plan the change in a version, an item named or not", () => {
    const base = { projectId: crypto.randomUUID(), id: crypto.randomUUID(), text: "Oui." };
    expect(clientChangeAnswerInput.parse(base).planIn).toBeUndefined();
    expect(
      clientChangeAnswerInput.parse({ ...base, planIn: { version: " 0.2.0 ", item: "F-020" } })
        .planIn,
    ).toEqual({ version: "0.2.0", item: "F-020" });
    expect(() => clientChangeAnswerInput.parse({ ...base, planIn: { item: "F-020" } })).toThrow();
  });
});
