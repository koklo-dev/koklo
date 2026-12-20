import { Conflict } from "@koklo/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IdeaPageState } from "../src/domain/pages.ts";
import { AUTOSAVE_DELAY_MS, type DraftStorage, PageSession } from "../src/ui/app/page-session.ts";

/** The server of one page, with the version rule of `writeEntity`: a save names the version it saw. */
function server(first: { text: string; version: number | null }) {
  const state = { ...first, dismissed: false, saves: 0, failNext: false };
  const page = (): IdeaPageState => ({
    id: "pour-qui",
    required: false,
    status: "draft",
    contentMd: state.text,
    dismissed: state.dismissed,
    version: state.version,
  });
  const call = async (id: string, input: unknown) => {
    const args = input as { contentMd: string; baseVersion: number | null };
    if (id === "idea.get") return { pages: [page()] };
    if (state.failNext) {
      state.failNext = false;
      throw new Error("offline");
    }
    if (id === "idea.updatePage") {
      if (args.baseVersion !== state.version) {
        throw new Conflict({
          key: "kit.error.editedMeanwhile",
          params: { version: state.version ?? 0 },
        });
      }
      state.saves += 1;
      state.text = args.contentMd;
      state.version = (state.version ?? 0) + 1;
    } else {
      state.dismissed = id === "idea.dismissPage";
      state.version = (state.version ?? 0) + 1;
    }
    return { page: page() };
  };
  return { state, call };
}

const keyOf = (error: unknown) => (error instanceof Conflict ? error.messageKey : undefined);
/** A `localStorage` kept in memory. */
function memoryStorage(): DraftStorage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    key: (index) => [...items.keys()][index] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

const sessionOn = (srv: ReturnType<typeof server>, storage?: DraftStorage) =>
  new PageSession(
    { projectId: "p", call: srv.call, keyOf, ...(storage ? { storage } : {}) },
    {
      id: "pour-qui",
      required: false,
      status: "draft",
      contentMd: srv.state.text,
      dismissed: false,
      version: srv.state.version,
    },
  );

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("a page's autosave", () => {
  it("saves once the text rests, one save for a burst of typing", async () => {
    const srv = server({ text: "", version: null });
    const session = sessionOn(srv);
    session.edit("L");
    session.edit("Les clientes");
    expect(session.getSnapshot()).toMatchObject({ text: "Les clientes", save: "saving" });
    expect(srv.state.saves).toBe(0);
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(srv.state).toMatchObject({ saves: 1, text: "Les clientes", version: 1 });
    expect(session.getSnapshot().save).toBe("saved");
  });

  it("saves what is typed while a save runs, and the pending text when the page is left", async () => {
    const srv = server({ text: "a", version: 1 });
    const session = sessionOn(srv);
    session.edit("ab");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    session.edit("abc");
    session.dispose();
    await vi.runAllTimersAsync();
    expect(srv.state.text).toBe("abc");
    expect(srv.state.version).toBe(3);
  });

  it("says a save failed, keeps the text, and saves it again on retry", async () => {
    const srv = server({ text: "a", version: 1 });
    const session = sessionOn(srv);
    srv.state.failNext = true;
    session.edit("ab");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(session.getSnapshot()).toMatchObject({ save: "failed", text: "ab" });
    expect(await session.flush()).toBe(true);
    expect(srv.state.text).toBe("ab");
  });
});

describe("two people writing the same page", () => {
  it("shows the second writer both texts and loses neither, whichever she keeps", async () => {
    const srv = server({ text: "Départ", version: 1 });
    const awa = sessionOn(srv);
    const lea = sessionOn(srv);
    awa.edit("Le texte d'Awa");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    lea.edit("Le texte de Léa");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(srv.state.text).toBe("Le texte d'Awa");
    expect(lea.getSnapshot()).toMatchObject({
      text: "Le texte de Léa",
      conflict: { text: "Le texte d'Awa", version: 2 },
    });
    // Not "saved" while the choice waits, the text cannot be typed over and nothing is sent.
    expect(lea.getSnapshot().save).toBe("conflict");
    lea.edit("Le texte de Léa, suite");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(lea.getSnapshot().text).toBe("Le texte de Léa");
    expect(srv.state.text).toBe("Le texte d'Awa");

    await lea.resolve("mine");
    expect(srv.state).toMatchObject({ text: "Le texte de Léa", version: 3 });
    expect(lea.getSnapshot()).toMatchObject({ conflict: null, save: "saved" });
  });

  it("takes the other text in when she keeps it", async () => {
    const srv = server({ text: "Départ", version: 1 });
    const awa = sessionOn(srv);
    const lea = sessionOn(srv);
    awa.edit("Awa");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    lea.edit("Léa");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    await lea.resolve("theirs");
    expect(lea.getSnapshot()).toMatchObject({ text: "Awa", conflict: null, save: "saved" });
    expect(srv.state).toMatchObject({ text: "Awa", version: 2 });
  });

  it("is no conflict when the other person wrote the same words", async () => {
    const srv = server({ text: "Départ", version: 1 });
    const awa = sessionOn(srv);
    const lea = sessionOn(srv);
    awa.edit("Pareil");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    lea.edit("Pareil");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(lea.getSnapshot()).toMatchObject({ conflict: null, save: "saved" });
    expect(srv.state.version).toBe(2);
  });
});

describe("setting a page aside", () => {
  it("saves the pending text first, then dismisses and restores", async () => {
    const srv = server({ text: "a", version: 1 });
    const session = sessionOn(srv);
    session.edit("ab");
    await session.setAside(true);
    expect(srv.state).toMatchObject({ text: "ab", dismissed: true });
    expect(session.getSnapshot().dismissed).toBe(true);
    await session.setAside(false);
    expect(session.getSnapshot()).toMatchObject({ dismissed: false, actionFailed: false });
    // The text typed after is saved on the version the action left, not refused.
    session.edit("abc");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(srv.state.text).toBe("abc");
  });

  it("tells when the action did not go through", async () => {
    const srv = server({ text: "a", version: 1 });
    const session = sessionOn(srv);
    srv.state.failNext = true;
    await session.setAside(true);
    expect(session.getSnapshot()).toMatchObject({ dismissed: false, actionFailed: true });
  });
});

describe("when the other side only set the page aside", () => {
  it("rebases on their version without a conflict and shows the page as dismissed", async () => {
    const srv = server({ text: "Départ", version: 1 });
    const lea = sessionOn(srv);
    // Awa dismissed the page (same text, version 2) while Léa was typing.
    srv.state.dismissed = true;
    srv.state.version = 2;
    lea.edit("Départ, suite");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(lea.getSnapshot()).toMatchObject({ conflict: null, save: "saved", dismissed: true });
    expect(srv.state).toMatchObject({ text: "Départ, suite", version: 3 });
  });
});

describe("the local draft", () => {
  it("is kept while unsaved, restored on the next visit, and dropped once saved", async () => {
    const storage = memoryStorage();
    const srv = server({ text: "a", version: 1 });
    srv.state.failNext = true;
    const first = sessionOn(srv, storage);
    first.edit("ab");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(first.getSnapshot().save).toBe("failed");
    // The page is left: the flush of dispose fails too, and the draft stays.
    srv.state.failNext = true;
    first.dispose();
    await vi.runAllTimersAsync();
    expect(storage.length).toBe(1);

    const second = sessionOn(srv, storage);
    expect(second.getSnapshot()).toMatchObject({ text: "ab", save: "saving" });
    second.start();
    await vi.runAllTimersAsync();
    expect(srv.state.text).toBe("ab");
    expect(second.getSnapshot().save).toBe("saved");
    expect(storage.length).toBe(0);
  });

  it("restores a draft written on an older version as a conflict, losing neither text", async () => {
    const storage = memoryStorage();
    const srv = server({ text: "a", version: 1 });
    const first = sessionOn(srv, storage);
    srv.state.failNext = true;
    first.edit("mon texte");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    srv.state.text = "leur texte";
    srv.state.version = 2;

    const second = sessionOn(srv, storage);
    second.start();
    await vi.runAllTimersAsync();
    expect(second.getSnapshot()).toMatchObject({
      text: "mon texte",
      save: "conflict",
      conflict: { text: "leur texte", version: 2 },
    });
  });

  it("is kept when the flush of dispose meets a conflict", async () => {
    const storage = memoryStorage();
    const srv = server({ text: "a", version: 1 });
    const session = sessionOn(srv, storage);
    session.edit("ab");
    srv.state.text = "autre";
    srv.state.version = 2;
    session.dispose();
    await vi.runAllTimersAsync();
    expect(srv.state.text).toBe("autre");
    expect(
      [...Array(storage.length).keys()].map((index) => storage.getItem(storage.key(index) ?? "")),
    ).toEqual(["ab"]);
  });
});

describe("setting a page aside, when the save before it fails", () => {
  it("tells it, and blocks typing while the call runs", async () => {
    const srv = server({ text: "a", version: 1 });
    const session = sessionOn(srv);
    session.edit("ab");
    srv.state.failNext = true;
    await session.setAside(true);
    expect(session.getSnapshot()).toMatchObject({
      actionFailed: true,
      busy: false,
      dismissed: false,
    });

    const running = session.setAside(true);
    expect(session.getSnapshot().busy).toBe(true);
    session.edit("typed meanwhile");
    await running;
    expect(session.getSnapshot().text).toBe("ab");
    expect(session.getSnapshot().busy).toBe(false);
  });
});
