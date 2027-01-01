import {
  type AnyModule,
  createFormatter,
  createTranslator,
  KitError,
  type KitSpecChange,
  type KitSpecVersion,
  type KitVersionState,
  kitMessages,
  type MessageCatalog,
  type OperationContext,
  runOperation,
  type SeedSpec,
} from "@koklo/kit";
import { DELIVERABLE_ITEM_FORMATS, withPlannedFor } from "@koklo/schema";
import type { ModuleHost } from "@koklo/shell";
import { useEffect, useState } from "react";
import { DEMO_PROJECT_ID } from "./shell-demo-projects.ts";

/**
 * The engine's deliverables for /dev/shell (KO-1312): the real Data, Technical and Architecture modules answer their own
 * operations in the browser, over a spec kept in this page's memory and filled by their seeds, so the boards
 * FinDonnees*, FinTechnique*, FinLivrablesSombre, FinMarieDonnees and FinMarieTechnique are compared with what the
 * modules really draw. `?deliverables=fige` is seed `data-fige` then `technical-fige` (and `architecture-fige`): each
 * frozen for v0.1.0 on 6 Feb. with Koklo's summary, v0.1.0 being built. For Marie, v0.1.0 is then handed to her
 * (`with_client`), so her `Votre projet` shows `Comment l’agence le construit`. The demo keeps what a page writes until
 * the page is reloaded; Koklo's proposal is not wired (it asks a model).
 */

/** The seed states each module plays, in the deliverables' order. */
const SEED_STATES: Readonly<Record<string, string>> = {
  data: "data-fige",
  technical: "technical-fige",
  architecture: "architecture-fige",
};

/** The modules of the engine the demo runs. */
export const DELIVERABLE_MODULES = Object.keys(SEED_STATES);

interface Row {
  readonly kind: string;
  readonly key: string;
  version: number;
  data: Record<string, unknown>;
  plannedFor: string | null;
  deleted: boolean;
}

interface VersionRow {
  number: string;
  state: KitVersionState;
  deliverables: Record<string, "frozen" | "dismissed">;
  deliverablesAt: Record<string, string>;
  submitted: { at: string; by: string | null } | null;
}

/** A refusal of the demo's spec, with the message key a Kit error carries. */
class DemoSpecError extends Error {
  readonly key: string;
  readonly params: Readonly<Record<string, unknown>> = {};
  constructor(key: string) {
    super(key);
    this.key = key;
  }
}

const FORMATS = new Map(
  Object.values(DELIVERABLE_ITEM_FORMATS)
    .flat()
    .map((format) => [format.kind, format] as const),
);

/** The spec of the demo project, in memory: what the sync and `writeEntity` would keep, with the codecs' keys and files. */
class DemoSpec {
  readonly rows: Row[] = [];
  readonly versions: VersionRow[] = [];

  private row(kind: string, key: string): Row | undefined {
    return this.rows.find((row) => row.kind === kind && row.key === key && !row.deleted);
  }

  private normalized(kind: string, data: Readonly<Record<string, unknown>>) {
    const format = FORMATS.get(kind);
    if (!format) return { key: String(data.id), data: { ...data } };
    const checked = format.validate(data);
    if (!checked.ok) throw new DemoSpecError("kit.error.invalidEntity");
    const value = checked.value as Record<string, unknown>;
    return { key: format.keyOf(value), data: value };
  }

  private current(): VersionRow | undefined {
    return this.versions.find((version) => version.state !== "delivered") ?? this.versions.at(-1);
  }

  create(kind: string, data: Readonly<Record<string, unknown>>, plannedFor?: string | null) {
    const { key, data: value } = this.normalized(kind, data);
    if (this.row(kind, key)) throw new DemoSpecError("kit.error.alreadyExists");
    const planned = FORMATS.get(kind)?.plannable
      ? plannedFor === undefined
        ? (this.current()?.number ?? null)
        : plannedFor
      : null;
    this.rows.push({ kind, key, version: 1, data: value, plannedFor: planned, deleted: false });
    return { key, version: 1 };
  }

  write(change: KitSpecChange) {
    if (change.op === "create") return this.create(change.kind, change.data, change.plannedFor);
    const row = this.row(change.kind, change.key);
    if (!row) throw new DemoSpecError("kit.error.notFound");
    if (change.baseVersion !== row.version) throw new DemoSpecError("kit.error.editedMeanwhile");
    row.version += 1;
    if (change.op === "delete") row.deleted = true;
    else {
      row.data = this.normalized(change.kind, change.data).data;
      if (change.plannedFor !== undefined) row.plannedFor = change.plannedFor;
    }
    return { key: row.key, version: row.version };
  }

  list(kind: string) {
    return this.rows
      .filter((row) => row.kind === kind && !row.deleted)
      .sort((a, b) => a.key.localeCompare(b.key))
      .map(({ key, version, data, plannedFor }) => ({ key, version, data, plannedFor }));
  }

  file(kind: string, key: string) {
    const row = this.row(kind, key);
    const format = FORMATS.get(kind);
    if (!row || !format) return null;
    const content = format.emit(row.data);
    return {
      path: format.pathOf(key),
      content: format.plannable ? withPlannedFor(content, row.plannedFor) : content,
    };
  }

  version(number: string, state: KitVersionState) {
    const found = this.versions.find((version) => version.number === number);
    if (found) found.state = state;
    else
      this.versions.push({ number, state, deliverables: {}, deliverablesAt: {}, submitted: null });
  }

  versionsRead(): KitSpecVersion[] {
    const current = this.current();
    return this.versions.map((version) => ({
      number: version.number,
      state: version.state,
      current: version === current,
      followed: version === current,
      signed: ["validated", "construction", "acceptance", "delivered"].includes(version.state),
      submitted: version.submitted,
      deliverables: { ...version.deliverables },
      deliverablesAt: { ...version.deliverablesAt },
    }));
  }

  seed(): SeedSpec {
    return {
      create: async (kind, data, plannedFor) => {
        this.create(kind, data as Record<string, unknown>, plannedFor);
      },
      version: async (number, state) => this.version(number, state),
      deliverable: async (number, deliverable, state, at) => {
        const version = this.versions.find((item) => item.number === number);
        if (!version) return;
        version.deliverables[deliverable] = state;
        version.deliverablesAt[deliverable] = at;
      },
    };
  }
}

const notWired = () => Promise.reject(new DemoSpecError("kit.error.unavailable"));
const quiet = () => undefined;

/** The runs tables of the modules (`data_runs`…): empty, Koklo has proposed nothing in the demo. */
const noRuns: OperationContext["db"] = {
  select: (async () => []) as never,
  get: (async () => null) as never,
  insert: notWired as never,
  update: (async () => []) as never,
  delete: notWired as never,
  transaction: (work) => work(noRuns),
  unscoped: () => noRuns,
  tryLock: () => Promise.resolve(true),
};

export type DeliverablesWho = "team" | "client";

/** The demo's deliverables, running the modules' operations over one spec in memory. */
export interface DeliverablesDemo {
  call<Output>(operation: string, input: unknown): Promise<Output> | undefined;
}

/**
 * Plays the modules' seeds into a new spec; for Marie, v0.1.0 is then with her (handed on 9 Feb., as her boards say).
 */
export async function deliverablesDemo(
  modules: readonly AnyModule[],
  catalogs: readonly MessageCatalog[],
  who: DeliverablesWho,
): Promise<DeliverablesDemo> {
  const spec = new DemoSpec();
  const own = modules.filter((module) => DELIVERABLE_MODULES.includes(module.id));
  const operations = new Map(
    own.flatMap((module) => (module.operations ?? []).map((op) => [op.id, op] as const)),
  );
  const t = createTranslator([kitMessages, ...catalogs]).forLocale("fr");
  const format = createFormatter("fr", "Africa/Lome");
  const permissions =
    who === "client"
      ? own.map((module) => `${module.id}.clientRead`)
      : own.flatMap((module) => [`${module.id}.read`, `${module.id}.write`, "framing.manage"]);
  const call = async <Output>(operation: string, input: unknown): Promise<Output> => {
    const found = operations.get(operation);
    if (!found) throw new DemoSpecError("kit.error.notFound");
    return (await runOperation(found, input as never, ctx)) as Output;
  };
  const ctx: OperationContext = {
    actor: { kind: "person", userId: who === "client" ? "marie" : "awa" },
    can: (permission) => Promise.resolve(permissions.includes(permission)),
    organizationId: "atelier-lumiere",
    spaceId: null,
    projectId: DEMO_PROJECT_ID,
    locale: "fr",
    timeZone: "Africa/Lome",
    t,
    format,
    db: noRuns,
    call: (operation, input) =>
      operation === "projects.people"
        ? (Promise.resolve({ clients: [{ name: "Marie Lefèvre", role: null }] }) as never)
        : call(operation, input),
    emit: () => Promise.resolve(),
    jobs: { enqueue: () => Promise.resolve(null) },
    storage: { put: notWired, get: notWired, delete: notWired, signedUrl: notWired },
    vault: { read: notWired, write: notWired, delete: notWired },
    spec: {
      list: async (kind) => spec.list(kind),
      keys: async (kind) => spec.rows.filter((row) => row.kind === kind).map((row) => row.key),
      versions: async () => spec.versionsRead(),
      evolutions: async () => [],
      snapshot: async () => [],
      file: async (kind, key) => spec.file(kind, key),
      lock: () => Promise.resolve(),
      write: async (change) => spec.write(change),
    },
    mail: { send: notWired },
    people: {
      names: async (ids) => new Map(ids.map((id) => [id, id === "awa" ? "Awa Diallo" : id])),
      organizationName: async () => "Atelier Lumière",
      notify: async () => 0,
    },
    log: { debug: quiet, info: quiet, warn: quiet, error: quiet },
  };
  for (const module of own) {
    const state = module.seed?.states?.find((item) => item.name === SEED_STATES[module.id]);
    // The seeds of these states only write the spec: the world and the tables are not read.
    await state?.run({
      world: {} as never,
      db: noRuns as never,
      state: state.name,
      spec: spec.seed(),
    });
  }
  if (who === "client") {
    spec.version("0.1.0", "with_client");
    const handed = spec.versions.find((version) => version.number === "0.1.0");
    if (handed) handed.submitted = { at: "2027-02-09T09:00:00.000Z", by: "awa" };
  }
  return {
    call: (operation, input) =>
      operations.has(operation)
        ? call(operation, { ...(input as object), projectId: DEMO_PROJECT_ID })
        : undefined,
  };
}

/** The host given, with the deliverables' operations answered by the demo once it is ready. */
export function withDemoDeliverables(host: ModuleHost, demo: DeliverablesDemo | null): ModuleHost {
  if (!demo) return host;
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) =>
      demo.call<Output>(operation, input) ?? host.call<Output>(operation, input),
    errorOf: (error) =>
      error instanceof DemoSpecError
        ? { key: error.key, params: error.params }
        : error instanceof KitError
          ? { key: error.messageKey, params: error.params }
          : host.errorOf(error),
  };
}

/** The demo's deliverables once the modules are loaded and their seeds played; null while off or not ready. */
export function useDeliverablesDemo(
  on: boolean,
  modules: readonly AnyModule[],
  catalogs: readonly MessageCatalog[],
  who: DeliverablesWho,
): DeliverablesDemo | null {
  const [demo, setDemo] = useState<DeliverablesDemo | null>(null);
  const ready = modules.some((module) => DELIVERABLE_MODULES.includes(module.id));
  useEffect(() => {
    if (!on || !ready) return;
    let live = true;
    void deliverablesDemo(modules, catalogs, who).then((made) => {
      if (live) setDemo(made);
    });
    return () => {
      live = false;
    };
  }, [on, ready, modules, catalogs, who]);
  return demo;
}
