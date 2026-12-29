import { afterEach, describe, expect, it } from "vitest";
import {
  clientSpecOf,
  forgetClientSpecs,
  readClientSpec,
} from "../src/ui/client/use-client-spec.ts";

const PROJECT = "11111111-1111-4111-8111-111111111111";

/** A `functional.clientSpec` whose answers the test gives, one read at a time. */
function server() {
  const reads: ((state: string) => void)[] = [];
  const call = (_operation: string, _input: unknown) =>
    new Promise<unknown>((resolve) => {
      reads.push((state) =>
        resolve({
          version: "0.1.0",
          state: "with_client",
          submitted: null,
          canValidate: true,
          groups: [{ id: "rappels", state }],
        }),
      );
    });
  return { call, reads };
}

const groupState = () => {
  const load = clientSpecOf(PROJECT);
  return load.phase === "ready" ? load.spec.groups[0]?.state : load.phase;
};

afterEach(() => forgetClientSpecs());

describe("readClientSpec (KO-507)", () => {
  it("reads once more when asked during a read that started before a validation", async () => {
    const { call, reads } = server();
    // The window's first read is under way when she validates a group and asks again.
    const first = readClientSpec(call, PROJECT);
    const after = readClientSpec(call, PROJECT, true);
    // Another ask meanwhile (the sidebar) shares the read to come.
    expect(readClientSpec(call, PROJECT, true)).toBe(after);
    expect(reads).toHaveLength(1);
    // The first read started before the validation: it says the group is still to validate.
    reads[0]?.("to_validate");
    await first;
    expect(groupState()).toBe("to_validate");
    await Promise.resolve();
    expect(reads).toHaveLength(2);
    reads[1]?.("validated");
    await after;
    expect(groupState()).toBe("validated");
    expect(reads).toHaveLength(2);
  });

  it("keeps what is shown during a quiet read", async () => {
    const { call, reads } = server();
    const read = readClientSpec(call, PROJECT);
    expect(groupState()).toBe("loading");
    reads[0]?.("to_validate");
    await read;
    expect(groupState()).toBe("to_validate");
    // A quiet read keeps what is shown while it reads.
    const quiet = readClientSpec(call, PROJECT, true);
    expect(groupState()).toBe("to_validate");
    reads[1]?.("validated");
    await quiet;
    expect(groupState()).toBe("validated");
    expect(reads).toHaveLength(2);
  });
});
