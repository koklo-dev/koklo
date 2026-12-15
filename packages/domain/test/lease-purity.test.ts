import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as domain from "../src/index.ts";

const srcDir = resolve(import.meta.dirname, "..", "src");

describe("B9 injected clock: no read of system time in src", () => {
  const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));

  it("references neither Date.now, nor new Date() without an argument, nor performance.now", () => {
    for (const file of files) {
      const source = readFileSync(resolve(srcDir, file), "utf8");
      expect(source, `${file} : Date.now`).not.toMatch(/Date\s*\.\s*now\b/);
      expect(source, `${file} : new Date()`).not.toMatch(/new\s+Date\s*\(\s*\)/);
      expect(source, `${file} : performance.now`).not.toMatch(/performance\s*\.\s*now\b/);
    }
  });

  it("separates leases, locks and project state into one file each", () => {
    expect(files).toEqual(expect.arrayContaining(["lease.ts", "lock.ts", "project-state.ts"]));
  });

  it("exports the API of leases, locks, state and typed errors", () => {
    for (const name of [
      "DEFAULT_LEASE_TTL_MS",
      "acquireLease",
      "heartbeat",
      "release",
      "isActive",
      "activeLeaseFor",
      "releaseExpired",
      "acquireLock",
      "releaseLock",
      "isLockActive",
      "createProjectState",
      "writeProjectState",
      "LeaseAlreadyHeldError",
      "LeaseExpiredError",
      "LeaseNotHeldByError",
      "InvalidLeaseError",
      "LockAlreadyHeldError",
      "NestedLockError",
      "LockNotHeldByError",
      "StaleProjectStateError",
      "InvalidProjectStateVersionError",
    ]) {
      expect(domain, name).toHaveProperty(name);
    }
  });

  it("every function that takes time receives it as an argument (arity)", () => {
    expect(domain.acquireLease.length).toBe(3);
    expect(domain.heartbeat.length).toBe(3);
    expect(domain.activeLeaseFor.length).toBe(3);
    expect(domain.releaseExpired.length).toBe(2);
    expect(domain.acquireLock.length).toBe(3);
  });
});
