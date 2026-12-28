/** How long the text rests before it is saved, as on the Idea's pages. */
export const AUTOSAVE_DELAY_MS = 800;

const EDITED_MEANWHILE = "kit.error.editedMeanwhile";

/** `conflict`: two versions wait for a choice. `invalid`: a title or a criterion is empty, nothing is sent. */
export type SaveState = "saved" | "saving" | "failed" | "conflict" | "invalid";

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface Versioned<Value> {
  readonly value: Value;
  /** The element's version on the server. */
  readonly version: number;
}

export interface RecordSnapshot<Value> {
  readonly value: Value;
  readonly save: SaveState;
  /** What someone else saved, while the two wait for a choice. */
  readonly conflict: Versioned<Value> | null;
  /** An action (planned for, move…) did not go through. */
  readonly actionFailed: boolean;
  /** An action is running: nothing can be typed meanwhile. */
  readonly busy: boolean;
}

export interface RecordPorts<Value> {
  /** Saves the value on top of `baseVersion`; gives the new version. */
  save(value: Value, baseVersion: number): Promise<number>;
  /** What the server holds now; null when the element is gone. */
  read(): Promise<Versioned<Value> | null>;
  /** The message key of an operation's failure, undefined for any other error. */
  keyOf(error: unknown): string | undefined;
  valid(value: Value): boolean;
  /** Keeps what is typed until it is saved, so a refused save, a crash or a closed tab loses nothing. */
  readonly storage?: DraftStorage | undefined;
  /** Where the draft is kept: one per element. */
  readonly draftKey: string;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * One element being written (a group, a feature): the same rules as a page of the Idea. It saves what is typed once it
 * rests, keeps the server's version beside it so a newer save is a conflict and never an overwrite, and keeps a draft
 * until the server holds the text. No React in here.
 */
export class RecordSession<Value> {
  readonly #ports: RecordPorts<Value>;
  readonly #listeners = new Set<() => void>();
  #snapshot: RecordSnapshot<Value>;
  #server: Versioned<Value>;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #running: Promise<boolean> | undefined;
  #restored = false;

  constructor(ports: RecordPorts<Value>, server: Versioned<Value>) {
    this.#ports = ports;
    this.#server = server;
    let value = server.value;
    const draft = this.#draft();
    if (draft && !same(draft.value, server.value)) {
      value = draft.value;
      // A draft typed on an older version is saved against it: the other person's save then shows as a conflict.
      if (draft.version !== server.version) this.#server = { ...server, version: draft.version };
      this.#restored = true;
    }
    this.#snapshot = {
      value,
      save: this.#restored ? "saving" : "saved",
      conflict: null,
      actionFailed: false,
      busy: false,
    };
  }

  #draft(): Versioned<Value> | undefined {
    try {
      const text = this.#ports.storage?.getItem(this.#ports.draftKey);
      return text ? (JSON.parse(text) as Versioned<Value>) : undefined;
    } catch {
      return undefined;
    }
  }

  #keepDraft() {
    const { storage, draftKey } = this.#ports;
    if (!storage) return;
    try {
      if (same(this.#snapshot.value, this.#server.value)) storage.removeItem(draftKey);
      else {
        storage.setItem(
          draftKey,
          JSON.stringify({ value: this.#snapshot.value, version: this.#server.version }),
        );
      }
    } catch {
      // A full or blocked storage only means no draft.
    }
  }

  get version(): number {
    return this.#server.version;
  }

  /** A draft restored from an earlier visit is saved now. */
  start() {
    if (!this.#restored) return;
    this.#restored = false;
    void this.flush();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = (): RecordSnapshot<Value> => this.#snapshot;

  #set(change: Partial<RecordSnapshot<Value>>) {
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) listener();
  }

  edit(value: Value) {
    if (this.#snapshot.conflict || this.#snapshot.busy) return;
    const valid = this.#ports.valid(value);
    this.#set({ value, save: valid ? "saving" : "invalid" });
    this.#keepDraft();
    clearTimeout(this.#timer);
    if (valid) this.#timer = setTimeout(() => void this.flush(), AUTOSAVE_DELAY_MS);
  }

  /** The person left: what was typed is saved now. */
  dispose() {
    clearTimeout(this.#timer);
    void this.flush();
  }

  /** Saves the value once it differs from the server's. False when it did not go through. */
  flush(): Promise<boolean> {
    clearTimeout(this.#timer);
    this.#running ??= this.#save().finally(() => {
      this.#running = undefined;
    });
    return this.#running;
  }

  async #save(): Promise<boolean> {
    // Round again to pick up what was typed while a save ran; a failure or a conflict ends it.
    for (;;) {
      if (this.#snapshot.conflict) return false;
      const mine = this.#snapshot.value;
      if (same(mine, this.#server.value)) {
        this.#set({ save: "saved" });
        return true;
      }
      if (!this.#ports.valid(mine)) {
        this.#set({ save: "invalid" });
        return false;
      }
      this.#set({ save: "saving" });
      try {
        const version = await this.#ports.save(mine, this.#server.version);
        this.#server = { value: mine, version };
        this.#keepDraft();
      } catch (error) {
        if (this.#ports.keyOf(error) !== EDITED_MEANWHILE) {
          this.#set({ save: "failed" });
          return false;
        }
        if (!(await this.#meanwhile(mine))) return false;
      }
    }
  }

  /**
   * Someone saved first. When what they saved is what I typed, or left the text as I last saw it (the feature was only
   * moved or re-planned), the save goes again on their version; else the two wait for a choice.
   */
  async #meanwhile(mine: Value): Promise<boolean> {
    try {
      const theirs = await this.#ports.read();
      if (!theirs) throw new Error("The element is gone");
      if (same(theirs.value, mine) || same(theirs.value, this.#server.value)) {
        this.#server = theirs;
        this.#keepDraft();
        return true;
      }
      this.#set({ conflict: theirs, save: "conflict" });
    } catch {
      this.#set({ save: "failed" });
    }
    return false;
  }

  async resolve(choice: "mine" | "theirs"): Promise<void> {
    const theirs = this.#snapshot.conflict;
    if (!theirs) return;
    this.#server = theirs;
    this.#set({
      conflict: null,
      save: "saving",
      ...(choice === "theirs" ? { value: theirs.value } : {}),
    });
    this.#keepDraft();
    await this.flush();
  }

  /**
   * An action on the element that is not typing (planned for, move, delete). What was typed is saved first, the action
   * runs on the version that leaves, and gives the new one. True when it went through.
   */
  async act(action: (baseVersion: number) => Promise<number | undefined>): Promise<boolean> {
    this.#set({ actionFailed: false, busy: true });
    try {
      if (!(await this.flush())) {
        if (!this.#snapshot.conflict) this.#set({ actionFailed: true });
        return false;
      }
      try {
        const version = await action(this.#server.version);
        if (version !== undefined) this.#server = { ...this.#server, version };
        return true;
      } catch {
        this.#set({ actionFailed: true });
        return false;
      }
    } finally {
      this.#set({ busy: false });
    }
  }
}
