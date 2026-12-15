import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as domain from "../src/index.ts";

/**
 * TK-46a: constants of the periodic reconciliation, shared by the worker (and read by the
 * integration tests). Expected file: `packages/domain/src/reconcile.ts`, re-exported by
 * `index.ts`. Pure, without I/O. The cron and the time zone stay in the worker (`jobs/reconcile.ts`).
 */
const constants = domain as unknown as Record<string, unknown>;
const srcFile = resolve(import.meta.dirname, "../src/reconcile.ts");

describe("constants of the reconciliation", () => {
  it("the pg-boss queue is called `reconcile`", () => {
    expect(constants.RECONCILE_QUEUE).toBe("reconcile");
  });

  it("grace period before judging a row orphaned: default 15 min, bounds 5 to 1440", () => {
    expect([
      constants.RECONCILE_GRACE_MINUTES_DEFAULT,
      constants.RECONCILE_GRACE_MINUTES_MIN,
      constants.RECONCILE_GRACE_MINUTES_MAX,
    ]).toEqual([15, 5, 1440]);
  });

  it("cap of rows re-enqueued per pass and per run: 200", () => {
    expect(constants.RECONCILE_MAX_REQUEUES_DEFAULT).toBe(200);
  });

  it("the advisory lock key is a safe, positive integer", () => {
    const key = constants.RECONCILE_LOCK_KEY;
    expect(typeof key).toBe("number");
    expect(Number.isSafeInteger(key)).toBe(true);
    expect(key as number).toBeGreaterThan(0);
  });

  it("lives in its own file, without dependencies (pure)", () => {
    expect(existsSync(srcFile)).toBe(true);
    expect(readFileSync(srcFile, "utf8")).not.toMatch(/^import .* from "(?!\.\/)/m);
  });
});
