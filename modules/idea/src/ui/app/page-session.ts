import type { IdeaPageId, IdeaPageState } from "../../domain/pages.ts";

/** How long the text rests before it is saved. */
export const AUTOSAVE_DELAY_MS = 800;

const EDITED_MEANWHILE = "kit.error.editedMeanwhile";

/** `conflict`: the text is not saved, two texts wait for a choice. */
export type SaveState = "saved" | "saving" | "failed" | "conflict";

/** Where unsaved text is kept in the browser (`localStorage`); left out, nothing is kept. */
export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** The text another person saved while this one was being written, with the version it has now. */
export interface TheirText {
  readonly text: string;
  readonly version: number;
  readonly dismissed: boolean;
}

export interface PageSnapshot {
  readonly text: string;
  readonly dismissed: boolean;
  readonly save: SaveState;
  /** Set while two texts wait for a choice: nothing is saved until it is made. */
  readonly conflict: TheirText | null;
  /** Dismissing or restoring did not go through. */
  readonly actionFailed: boolean;
  /** Dismissing or restoring is running: the text cannot be typed meanwhile. */
  readonly busy: boolean;
}

/** What a page's session needs from the host: the operations of the idea, for the open project. */
export interface PageSessionPorts {
  readonly projectId: string;
  call(operationId: string, input: unknown): Promise<unknown>;
  /** The message key of an operation's failure, undefined for any other error. */
  keyOf(error: unknown): string | undefined;
  /** Keeps what is typed until it is saved, so a refused save, a crash or a closed tab loses nothing. */
  readonly storage?: DraftStorage;
}

const DRAFT_PREFIX = "koklo.idea.draft";

/**
 * One page being written: its text, the autosave and what happens when someone else saved the page first. It keeps the
 * version the server holds beside the text, so a save names the version the person saw and a newer one is a conflict,
 * never an overwrite. While a conflict is open the text stays as typed and nothing is saved, so neither text is lost.
 * No React in here: the screen subscribes to it (`useSyncExternalStore`), and the tests drive it directly.
 */
export class PageSession {
  readonly #ports: PageSessionPorts;
  readonly #id: IdeaPageId;
  readonly #listeners = new Set<() => void>();
  #snapshot: PageSnapshot;
  #server: { version: number | null; text: string };
  #timer: ReturnType<typeof setTimeout> | undefined;
  #running: Promise<boolean> | undefined;
  #draftKey: string | undefined;
  #restored = false;

  constructor(ports: PageSessionPorts, page: IdeaPageState) {
    this.#ports = ports;
    this.#id = page.id;
    this.#server = { version: page.version, text: page.contentMd };
    const draft = this.#findDraft(page);
    if (draft) {
      // A draft kept for an older version is saved against that version: the other person's save then shows as a
      // conflict, and the draft is one of the two texts.
      this.#server = {
        version: draft.base,
        text: draft.base === page.version ? page.contentMd : "",
      };
      this.#draftKey = this.#key(draft.base);
      this.#restored = true;
    }
    this.#snapshot = {
      text: draft?.text ?? page.contentMd,
      dismissed: page.dismissed,
      save: draft ? "saving" : "saved",
      conflict: null,
      actionFailed: false,
      busy: false,
    };
  }

  #prefix(): string {
    return `${DRAFT_PREFIX}:${this.#ports.projectId}:${this.#id}:`;
  }

  #key(base: number | null): string {
    return `${this.#prefix()}${base ?? "new"}`;
  }

  /** The draft kept for this page: the one for the version shown, else the one for the newest older version. */
  #findDraft(page: IdeaPageState): { base: number | null; text: string } | undefined {
    const storage = this.#ports.storage;
    if (!storage) return undefined;
    try {
      const prefix = this.#prefix();
      const found: { base: number | null; text: string }[] = [];
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (!key?.startsWith(prefix)) continue;
        const tail = key.slice(prefix.length);
        const text = storage.getItem(key);
        if (text === null) continue;
        found.push({ base: tail === "new" ? null : Number(tail), text });
      }
      const exact = found.find((draft) => draft.base === page.version);
      const stale = found
        .filter((draft) => draft.base !== page.version)
        .sort((a, b) => (b.base ?? 0) - (a.base ?? 0))[0];
      const pick = exact ?? stale;
      if (pick && pick.base === page.version && pick.text === page.contentMd) {
        storage.removeItem(this.#key(pick.base));
        return undefined;
      }
      return pick;
    } catch {
      return undefined;
    }
  }

  /** Keeps the typed text under the version it was typed on, or drops the draft once the server holds the text. */
  #syncDraft() {
    const storage = this.#ports.storage;
    if (!storage) return;
    try {
      const key = this.#key(this.#server.version);
      if (this.#snapshot.text !== this.#server.text) storage.setItem(key, this.#snapshot.text);
      else storage.removeItem(key);
      if (this.#draftKey && this.#draftKey !== key) storage.removeItem(this.#draftKey);
      this.#draftKey = key;
    } catch {
      // A full or blocked storage only means no draft.
    }
  }

  /** The screen shows the page: a draft restored from an earlier visit is saved now. */
  start() {
    if (!this.#restored) return;
    this.#restored = false;
    void this.flush();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = (): PageSnapshot => this.#snapshot;

  #set(change: Partial<PageSnapshot>) {
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) listener();
  }

  /** The person typed: the text is kept and saved once it rests. */
  edit(text: string) {
    // While two texts wait for a choice, or an action runs, the text is not changed.
    if (this.#snapshot.conflict || this.#snapshot.busy) return;
    this.#set({ text, save: "saving" });
    this.#syncDraft();
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.flush(), AUTOSAVE_DELAY_MS);
  }

  /** The person left the page: what was typed is saved now. A save that fails or conflicts leaves the draft kept. */
  dispose() {
    clearTimeout(this.#timer);
    void this.flush();
  }

  /**
   * Saves the text once it differs from the server's; a save already running is waited for, and picks up what was typed
   * meanwhile. False when it did not go through (a failure, or a conflict waiting for a choice).
   */
  flush(): Promise<boolean> {
    clearTimeout(this.#timer);
    this.#running ??= this.#save().finally(() => {
      this.#running = undefined;
    });
    return this.#running;
  }

  async #save(): Promise<boolean> {
    // A save goes round again to pick up what was typed while it ran; a failure or a conflict ends it.
    for (;;) {
      if (this.#snapshot.conflict) return false;
      const mine = this.#snapshot.text;
      if (mine === this.#server.text) {
        this.#set({ save: "saved" });
        return true;
      }
      this.#set({ save: "saving" });
      const outcome = await this.#send(mine);
      if (outcome === "stopped") return false;
    }
  }

  /** "again": go round once more (what was typed meanwhile, or the page changed with the same words). */
  async #send(mine: string): Promise<"again" | "stopped"> {
    try {
      const out = (await this.#ports.call("idea.updatePage", {
        projectId: this.#ports.projectId,
        page: this.#id,
        contentMd: mine,
        baseVersion: this.#server.version,
      })) as { page: IdeaPageState };
      this.#server = { version: out.page.version, text: mine };
      this.#syncDraft();
      return "again";
    } catch (error) {
      if (this.#ports.keyOf(error) !== EDITED_MEANWHILE) {
        this.#set({ save: "failed" });
        return "stopped";
      }
      return this.#meanwhile(mine);
    }
  }

  /**
   * Someone saved first: read what they saved. The same words are no conflict, and neither is a change that left the
   * text as I last saw it (the page was only set aside or restored): the save goes again on their version. Different
   * words wait for a choice.
   */
  async #meanwhile(mine: string): Promise<"again" | "stopped"> {
    try {
      const theirs = await this.#theirs();
      if (!theirs) throw new Error("The page is gone");
      this.#set({ dismissed: theirs.dismissed });
      if (theirs.text === mine || theirs.text === this.#server.text) {
        this.#server = {
          version: theirs.version,
          text: theirs.text === mine ? mine : this.#server.text,
        };
        this.#syncDraft();
        return "again";
      }
      this.#set({ conflict: theirs, save: "conflict" });
    } catch {
      this.#set({ save: "failed" });
    }
    return "stopped";
  }

  async #theirs(): Promise<TheirText | null> {
    const { pages } = (await this.#ports.call("idea.get", {
      projectId: this.#ports.projectId,
    })) as { pages: IdeaPageState[] };
    const page = pages.find((item) => item.id === this.#id);
    return page && page.version !== null
      ? { text: page.contentMd, version: page.version, dismissed: page.dismissed }
      : null;
  }

  /** "Keep mine" saves this text on top of the other person's version; "keep theirs" takes their text in. */
  async resolve(choice: "mine" | "theirs"): Promise<void> {
    const theirs = this.#snapshot.conflict;
    if (!theirs) return;
    this.#server = { version: theirs.version, text: theirs.text };
    this.#set({
      conflict: null,
      save: "saving",
      ...(choice === "theirs" ? { text: theirs.text } : {}),
    });
    this.#syncDraft();
    await this.flush();
  }

  /**
   * Dismisses or restores the page. What was typed is saved first, so the version the action leaves is the text's; the
   * text cannot be typed while it runs, and a failure of the save or of the action is shown.
   */
  async setAside(aside: boolean): Promise<void> {
    this.#set({ actionFailed: false, busy: true });
    try {
      if (!(await this.flush())) {
        // A conflict has its own panel; any other failure is told here.
        if (!this.#snapshot.conflict) this.#set({ actionFailed: true });
        return;
      }
      try {
        const out = (await this.#ports.call(aside ? "idea.dismissPage" : "idea.restorePage", {
          projectId: this.#ports.projectId,
          page: this.#id,
        })) as { page: IdeaPageState };
        this.#server = { version: out.page.version, text: this.#server.text };
        this.#syncDraft();
        this.#set({ dismissed: out.page.dismissed });
      } catch {
        this.#set({ actionFailed: true });
      }
    } finally {
      this.#set({ busy: false });
    }
  }
}
