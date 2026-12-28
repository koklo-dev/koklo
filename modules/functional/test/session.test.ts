import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTOSAVE_DELAY_MS,
  type DraftStorage,
  RecordSession,
  type Versioned,
} from "../src/ui/app/record-session.ts";

const storage = (): DraftStorage & { items: Map<string, string> } => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
};

/** A server holding one text, refusing a save on an older version. */
function server(text = "a") {
  const state: Versioned<string> & { down?: boolean; gone?: boolean } = { value: text, version: 1 };
  const held = { ...state };
  const ports = {
    save: vi.fn(async (value: string, base: number) => {
      if (held.down) throw new Error("down");
      if (base !== held.version)
        throw Object.assign(new Error(), { key: "kit.error.editedMeanwhile" });
      held.value = value;
      held.version += 1;
      return held.version;
    }),
    read: async () => (held.gone ? null : { value: held.value, version: held.version }),
    keyOf: (error: unknown) => (error as { key?: string }).key,
    valid: (value: string) => value.trim() !== "",
    draftKey: "draft",
  };
  return { held, ports };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the autosave of a sheet (KO-403)", () => {
  it("saves once the text rests, and drops the draft", async () => {
    const { held, ports } = server();
    const kept = storage();
    const session = new RecordSession({ ...ports, storage: kept }, { value: "a", version: 1 });
    session.edit("ab");
    session.edit("abc");
    expect(session.getSnapshot().save).toBe("saving");
    expect(kept.items.size).toBe(1);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(ports.save).toHaveBeenCalledTimes(1);
    expect(held.value).toBe("abc");
    expect(session.getSnapshot().save).toBe("saved");
    expect(session.version).toBe(2);
    expect(kept.items.size).toBe(0);
  });

  it("sends nothing while a required text is empty", async () => {
    const { ports } = server();
    const session = new RecordSession(ports, { value: "a", version: 1 });
    session.edit(" ");
    expect(await session.flush()).toBe(false);
    expect(session.getSnapshot().save).toBe("invalid");
    expect(ports.save).not.toHaveBeenCalled();
  });

  it("says a failed save, keeps the draft, and saves it on the next visit", async () => {
    const { held, ports } = server();
    const kept = storage();
    held.down = true;
    const first = new RecordSession({ ...ports, storage: kept }, { value: "a", version: 1 });
    first.edit("b");
    first.dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(first.getSnapshot().save).toBe("failed");
    held.down = false;
    const again = new RecordSession({ ...ports, storage: kept }, { value: "a", version: 1 });
    expect(again.getSnapshot()).toMatchObject({ value: "b", save: "saving" });
    again.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(held.value).toBe("b");
  });

  it.each([
    ["mine", "mine"],
    ["theirs", "theirs"],
  ] as const)("asks which text to keep when someone saved first: %s", async (choice, kept) => {
    const { held, ports } = server();
    const session = new RecordSession(ports, { value: "a", version: 1 });
    held.value = "theirs";
    held.version = 2;
    session.edit("mine");
    expect(await session.flush()).toBe(false);
    expect(session.getSnapshot()).toMatchObject({ save: "conflict" });
    session.edit("ignored while two texts wait");
    await session.resolve(choice);
    expect(held.value).toBe(kept);
    expect(session.getSnapshot()).toMatchObject({ value: kept, conflict: null, save: "saved" });
  });

  it("saves again when the other change left the text as it was (moved, re-planned)", async () => {
    const { held, ports } = server();
    const session = new RecordSession(ports, { value: "a", version: 1 });
    held.version = 2;
    session.edit("mine");
    expect(await session.flush()).toBe(true);
    expect(held.value).toBe("mine");
  });

  it("says a failure when the element is gone", async () => {
    const { held, ports } = server();
    const session = new RecordSession(ports, { value: "a", version: 1 });
    held.version = 2;
    held.gone = true;
    session.edit("mine");
    expect(await session.flush()).toBe(false);
    expect(session.getSnapshot().save).toBe("failed");
  });

  it("saves what was typed before an action, and tells when the action fails", async () => {
    const { held, ports } = server();
    const session = new RecordSession(ports, { value: "a", version: 1 });
    session.edit("b");
    const done = await session.act(async (base) => base + 1);
    expect(done).toBe(true);
    expect(held.value).toBe("b");
    expect(session.version).toBe(3);
    const failed = await session.act(async () => {
      throw new Error("no");
    });
    expect(failed).toBe(false);
    expect(session.getSnapshot().actionFailed).toBe(true);
    held.down = true;
    session.edit("c");
    expect(await session.act(async () => undefined)).toBe(false);
  });
});
