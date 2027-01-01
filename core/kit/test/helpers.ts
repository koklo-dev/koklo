import {
  type AnyModule,
  createFormatter,
  createTranslator,
  defineModule,
  defineOperation,
  kitMessages,
  type ModuleDefinition,
  type OperationContext,
  z,
} from "../src/index.ts";

const notWired = () => Promise.reject(new Error("not wired in this test"));

export function fakeContext(overrides: Partial<OperationContext> = {}): OperationContext {
  const db: OperationContext["db"] = {
    select: notWired,
    get: notWired,
    insert: notWired,
    update: notWired,
    delete: notWired,
    transaction: (work) => work(db),
    unscoped: () => db,
    tryLock: () => Promise.resolve(true),
  };
  const noop = () => undefined;
  return {
    actor: { kind: "person", userId: "user-1" },
    can: () => Promise.resolve(true),
    organizationId: "org-1",
    spaceId: "space-1",
    projectId: null,
    locale: "fr-FR",
    timeZone: "Europe/Paris",
    t: createTranslator([kitMessages]).forLocale("fr-FR"),
    format: createFormatter("fr-FR", "Europe/Paris"),
    db,
    call: notWired,
    emit: () => Promise.resolve(),
    jobs: { enqueue: () => Promise.resolve(null) },
    storage: { put: notWired, get: notWired, delete: notWired, signedUrl: notWired },
    vault: { read: notWired, write: notWired, delete: notWired },
    spec: {
      list: async () => [],
      keys: async () => [],
      versions: async () => [],
      evolutions: async () => [],
      snapshot: async () => [],
      file: async () => null,
      lock: async () => undefined,
      write: notWired,
    },
    mail: { send: notWired },
    people: { names: notWired, organizationName: notWired, notify: notWired },
    log: { debug: noop, info: noop, warn: noop, error: noop },
    ...overrides,
  };
}

export function operation(id: string, permission: string) {
  return defineOperation({
    id,
    summary: "Does something.",
    permission,
    input: z.object({}),
    output: z.object({}),
    effect: "read",
    run: () => Promise.resolve({}),
  });
}

/** A valid module; override any field to break it. */
export function moduleOf(id: string, overrides: Partial<ModuleDefinition> = {}): AnyModule {
  return defineModule({
    id,
    name: id,
    color: "#3b82f6",
    spaces: ["product"],
    permissions: [`${id}.read`, `${id}.write`],
    operations: [operation(`${id}.list`, `${id}.read`)],
    ...overrides,
  });
}

/** Builds a value that skips the type checks, to test what startup does with a broken manifest. */
export function untyped<T>(value: unknown): T {
  return value as T;
}
