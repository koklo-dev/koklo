import {
  type EventNotice,
  MODULE_EVENTS_CHANNEL,
  NOTIFICATIONS_CHANNEL,
  type NotificationNotice,
} from "@koklo/events";
import { EVENTS_CHANNEL, type KokloEvent } from "@koklo/sync";
import pg from "pg";

/** What the SSE stream relays: sync events, and module events (KO-007) as a notice without their payload. */
export type RelayedEvent = KokloEvent | EventNotice;

type Listener = (event: RelayedEvent) => void;
type PersonListener = (notice: NotificationNotice) => void;

/**
 * Une seule connexion Postgres en écoute (`LISTEN koklo_events`) pour tout le serveur ; chaque flux SSE s'abonne aux
 * projets qu'il suit. Fonctionne tel quel avec plusieurs serveurs d'API : chacun écoute le même canal.
 */
export class EventHub {
  readonly #listeners = new Map<string, Set<Listener>>();
  readonly #people = new Map<string, Set<PersonListener>>();
  #client: pg.Client | undefined;

  readonly #databaseUrl: string;

  constructor(databaseUrl: string) {
    this.#databaseUrl = databaseUrl;
  }

  async start(): Promise<void> {
    const client = new pg.Client({ connectionString: this.#databaseUrl });
    await client.connect();
    client.on("notification", (message) => {
      if (message.channel === NOTIFICATIONS_CHANNEL && message.payload) {
        this.#relayToPerson(message.payload);
        return;
      }
      const known = message.channel === EVENTS_CHANNEL || message.channel === MODULE_EVENTS_CHANNEL;
      if (!known || !message.payload) return;
      let event: RelayedEvent;
      try {
        event = JSON.parse(message.payload) as RelayedEvent;
      } catch {
        return;
      }
      // Streams follow projects: a module event outside any project is not relayed yet.
      if (event.projectId === null) return;
      for (const listener of this.#listeners.get(event.projectId) ?? []) listener(event);
    });
    client.on("error", () => {
      // Connexion perdue : on la rouvre ; les navigateurs rejouent ce qu'ils ont manqué par `Last-Event-ID`.
      this.#client = undefined;
      setTimeout(() => void this.start().catch(() => undefined), 1_000);
    });
    await client.query(`listen ${EVENTS_CHANNEL}`);
    await client.query(`listen ${MODULE_EVENTS_CHANNEL}`);
    await client.query(`listen ${NOTIFICATIONS_CHANNEL}`);
    this.#client = client;
  }

  subscribe(projectId: string, listener: Listener): () => void {
    let set = this.#listeners.get(projectId);
    if (!set) {
      set = new Set();
      this.#listeners.set(projectId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set?.size === 0) this.#listeners.delete(projectId);
    };
  }

  /** New notifications of one person (KO-011), whatever project her screen follows. */
  subscribePerson(userId: string, listener: PersonListener): () => void {
    let set = this.#people.get(userId);
    if (!set) {
      set = new Set();
      this.#people.set(userId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set?.size === 0) this.#people.delete(userId);
    };
  }

  #relayToPerson(payload: string): void {
    let notice: NotificationNotice;
    try {
      notice = JSON.parse(payload) as NotificationNotice;
    } catch {
      return;
    }
    for (const listener of this.#people.get(notice.userId) ?? []) listener(notice);
  }

  async stop(): Promise<void> {
    await this.#client?.end();
  }
}
