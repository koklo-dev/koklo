import { describe, expect, it } from "vitest";
import {
  acquireLease,
  activeLeaseFor,
  DEFAULT_LEASE_TTL_MS,
  type Holder,
  heartbeat,
  InvalidInstantError,
  InvalidLeaseError,
  InvalidTicketKeyError,
  isActive,
  type Lease,
  LeaseAlreadyHeldError,
  LeaseExpiredError,
  LeaseNotHeldByError,
  release,
  releaseExpired,
} from "../src/index.ts";
import { at, member, runner, T0, throwsA } from "./clock-helpers.ts";

const request = (
  ticket: string,
  holder: Holder = runner("R1"),
  extra: Record<string, unknown> = {},
) => ({
  ticket,
  holder,
  branch: `feat/${ticket.toLowerCase()}`,
  worktree: `/work/${ticket.toLowerCase()}`,
  ...extra,
});

const take = (leases: readonly Lease[], ticket: string, holder: Holder = runner("R1"), now = T0) =>
  acquireLease(leases, request(ticket, holder), now);

describe("incident-03-expired-lease-frees-ticket", () => {
  it("incident-03-expired-lease-frees-ticket", () => {
    const { lease: first, leases } = take([], "TK-1", runner("R1"));
    const snapshot = JSON.stringify(first);

    // L1: at 14 min 59 s the lease is active, a second acquirer is refused with the active lease.
    expect(activeLeaseFor(leases, "TK-1", at(14, 59))).toEqual(first);
    try {
      acquireLease(leases, request("TK-1", runner("R2")), at(14, 59));
      expect.unreachable("LeaseAlreadyHeldError attendue");
    } catch (error) {
      expect(error).toBeInstanceOf(LeaseAlreadyHeldError);
      expect((error as LeaseAlreadyHeldError).lease).toEqual(first);
    }

    // L2: at the bound and after, the ticket is free without any recovery step.
    for (const now of [at(15), at(15, 1)]) {
      expect(activeLeaseFor(leases, "TK-1", now)).toBeNull();
      const { lease: second, leases: after } = acquireLease(
        leases,
        request("TK-1", runner("R2")),
        now,
      );
      expect(second.holder).toEqual(runner("R2"));
      expect(activeLeaseFor(after, "TK-1", now)).toEqual(second);
      expect(JSON.stringify(first)).toBe(snapshot);
    }
  });

  it("L3: the expired holder can no longer heartbeat", () => {
    const { lease } = take([], "TK-1");
    throwsA(() => heartbeat(lease, runner("R1"), at(16)), LeaseExpiredError);
    throwsA(() => heartbeat(lease, runner("R1"), at(15)), LeaseExpiredError);
  });

  it("L4: releaseExpired separates active and expired leases, without mutating, idempotently", () => {
    const a = take([], "TK-1", runner("R1"), T0);
    const b = acquireLease(a.leases, request("TK-2", runner("R2")), at(10));
    const input = Object.freeze([...b.leases]);
    const before = JSON.stringify(input);
    const result = releaseExpired(input, at(16));
    expect(result.expired).toEqual([a.lease]);
    expect(result.active).toEqual([b.lease]);
    expect(JSON.stringify(input)).toBe(before);
    const again = releaseExpired(result.active, at(16));
    expect(again.active).toEqual(result.active);
    expect(again.expired).toEqual([]);
  });

  it("L5: the expiry of a ticket does not affect the other tickets", () => {
    const a = take([], "TK-1", runner("R1"), T0);
    const b = acquireLease(a.leases, request("TK-2", runner("R2")), at(10));
    expect(activeLeaseFor(b.leases, "TK-1", at(16))).toBeNull();
    expect(activeLeaseFor(b.leases, "TK-2", at(16))).toEqual(b.lease);
  });
});

describe("CA2 lease: additional cases", () => {
  it("default TTL of 15 minutes and fields of the lease", () => {
    expect(DEFAULT_LEASE_TTL_MS).toBe(900_000);
    const { lease } = take([], "TK-1");
    expect(lease).toMatchObject({
      ticket: "TK-1",
      holder: runner("R1"),
      branch: "feat/tk-1",
      worktree: "/work/tk-1",
      acquiredAt: T0,
      heartbeatAt: T0,
      expiresAt: at(15),
    });
  });

  it("bornes d'expiration : actif ssi now < expiresAt (borne exclusive)", () => {
    const { lease } = take([], "TK-1");
    expect(isActive(lease, at(14, 59))).toBe(true);
    expect(isActive(lease, at(15))).toBe(false);
    expect(isActive(lease, at(15, 1))).toBe(false);
  });

  it("TTL surchargeable", () => {
    const { lease } = acquireLease([], request("TK-1", runner("R1"), { ttlMs: 60_000 }), T0);
    expect(lease.expiresAt).toBe(at(1));
  });
});

describe("CA2 lease: uniqueness and holders", () => {
  it("B1: a single active lease per ticket, two different tickets succeed", () => {
    const first = take([], "TK-1", runner("R1"));
    throwsA(
      () => acquireLease(first.leases, request("TK-1", runner("R2")), T0),
      LeaseAlreadyHeldError,
    );
    const other = acquireLease(first.leases, request("TK-2", runner("R2")), T0);
    expect(other.leases).toHaveLength(2);
  });

  it("B2: a member's lease blocks a runner", () => {
    const { leases, lease } = take([], "TK-1", member("alice"));
    throwsA(
      () => acquireLease(leases, request("TK-1", runner("R1")), at(1)),
      LeaseAlreadyHeldError,
    );
    expect(lease.holder).toEqual(member("alice"));
  });

  it("B3: empty branch or worktree, invalid key, invalid instant", () => {
    for (const field of ["branch", "worktree"]) {
      try {
        acquireLease([], request("TK-1", runner("R1"), { [field]: "" }), T0);
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(InvalidLeaseError);
        expect((error as InvalidLeaseError).field).toBe(field);
      }
    }
    throwsA(() => acquireLease([], request("tk-1"), T0), InvalidTicketKeyError);
    throwsA(
      () => acquireLease([], request("TK-1", { kind: "runner", id: "" }), T0),
      InvalidLeaseError,
    );
    throwsA(() => acquireLease([], request("TK-1"), "pas une date"), InvalidInstantError);
  });
});

describe("CA2 lease: heartbeat and wrong holder", () => {
  it("B4: a heartbeat pushes the expiry back to now + ttl", () => {
    const { lease } = take([], "TK-1");
    const beaten = heartbeat(lease, runner("R1"), at(10));
    expect(beaten.heartbeatAt).toBe(at(10));
    expect(beaten.expiresAt).toBe(at(25));
    expect(beaten.acquiredAt).toBe(T0);
    expect(isActive(beaten, at(20))).toBe(true);
    expect(isActive(beaten, at(25))).toBe(false);
    expect(lease.expiresAt).toBe(at(15));
  });

  it("B5: wrong holder for heartbeat and release", () => {
    const { lease } = take([], "TK-1");
    const before = JSON.stringify(lease);
    throwsA(() => heartbeat(lease, runner("R2"), at(1)), LeaseNotHeldByError);
    throwsA(() => release(lease, runner("R2")), LeaseNotHeldByError);
    throwsA(() => release(lease, member("R1")), LeaseNotHeldByError);
    expect(JSON.stringify(lease)).toBe(before);
  });
});

describe("CA2 lease: release, TTL, immutability", () => {
  it("B6: after release, the ticket can be taken again before expiry", () => {
    const { lease } = take([], "TK-1");
    const released = release(lease, runner("R1"));
    expect(isActive(released, at(1))).toBe(false);
    expect(activeLeaseFor([released], "TK-1", at(1))).toBeNull();
    const next = acquireLease([released], request("TK-1", runner("R2")), at(1));
    expect(next.lease.holder).toEqual(runner("R2"));
    expect(isActive(lease, at(1))).toBe(true);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("B7: TTL %s refused", (ttlMs) => {
    throwsA(
      () => acquireLease([], request("TK-1", runner("R1"), { ttlMs }), T0),
      InvalidLeaseError,
    );
  });

  it("B8: frozen results, inputs not mutated", () => {
    const input: readonly Lease[] = Object.freeze([]);
    const { lease, leases } = acquireLease(input, request("TK-1"), T0);
    expect(input).toHaveLength(0);
    expect(Object.isFrozen(lease)).toBe(true);
    expect(Object.isFrozen(lease.holder)).toBe(true);
    expect(Object.isFrozen(leases)).toBe(true);
    expect(Object.isFrozen(heartbeat(lease, runner("R1"), at(1)))).toBe(true);
    expect(Object.isFrozen(release(lease, runner("R1")))).toBe(true);
  });

  it("a holder can hold several leases on different tickets", () => {
    const a = take([], "TK-1", runner("R1"));
    const b = acquireLease(a.leases, request("TK-2", runner("R1")), T0);
    expect(b.leases).toHaveLength(2);
  });
});
