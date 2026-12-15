/** Test clock: instants are always given by the test, never read from the system. */
export const T0 = "2026-01-01T10:00:00.000Z";
const MIN = 60_000;

/** ISO instant = T0 + minutes + seconds (pure arithmetic on literals). */
export const at = (minutes: number, seconds = 0): string =>
  new Date(Date.parse(T0) + minutes * MIN + seconds * 1000).toISOString();

export const runner = (id: string) => ({ kind: "runner", id }) as const;
export const member = (id: string) => ({ kind: "member", id }) as const;

/** Requires an error of the given class; fails if the class does not exist (never toThrow(undefined)). */
export const throwsA = (fn: () => unknown, errorClass: unknown): void => {
  let thrown: unknown;
  try {
    fn();
  } catch (error) {
    thrown = error;
  }
  if (typeof errorClass !== "function") throw new Error("classe d'erreur non exportée");
  if (!(thrown instanceof errorClass)) {
    throw new Error(`expected error ${errorClass.name}, got ${String(thrown)}`);
  }
};
