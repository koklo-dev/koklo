import { describe, expect, it } from "vitest";
import { resolveEffectiveRules } from "../src/index.ts";
import {
  AUTHOR,
  FUTURE,
  input,
  layer,
  NOW,
  PAST,
  resolveOk,
  ruleIds,
  ruleOf,
  SRC_FILE,
  WHY,
  waiver,
} from "./compose-fixtures.ts";

const withWaiver = (w = waiver("node.tests"), extra = {}) =>
  resolveOk({ layers: [layer("project", { waivers: [w] })], ...extra });

describe("traced waivers", () => {
  it("valid (author, justification, future expiry): rule removed for that file, recorded", () => {
    const r = withWaiver();
    expect(ruleIds(r)).not.toContain("node.tests");
    expect(r.conflicts).toEqual([]);
    expect(r.waivers).toEqual([
      {
        ruleId: "node.tests",
        file: SRC_FILE,
        author: AUTHOR,
        justification: WHY,
        expires: FUTURE,
        level: "project",
      },
    ]);
  });
  it("only applies to its file: elsewhere the rule stays and the waiver is not listed", () => {
    const r = withWaiver(waiver("node.tests"), { path: "packages/api/src/b.ts" });
    expect(ruleIds(r)).toContain("node.tests");
    expect(r.waivers).toEqual([]);
  });
  it("does not touch the other rules", () => {
    expect(ruleIds(withWaiver())).toEqual(["global.scope", "global.secrets", "node.esm"]);
  });
  it("bound included: expires on the day of now = still valid", () => {
    expect(ruleIds(withWaiver(waiver("node.tests", { expires: NOW })))).not.toContain("node.tests");
  });
  it("accepts now as an ISO date-time (day compared)", () => {
    const r = withWaiver(waiver("node.tests", { expires: NOW }), { now: `${NOW}T23:59:59Z` });
    expect(ruleIds(r)).not.toContain("node.tests");
  });
});

describe("recorded waivers: expiry and refusal", () => {
  it("expired: ignored (the rule stays) + 'expired' conflict", () => {
    const r = withWaiver(waiver("node.tests", { expires: PAST }));
    expect(ruleOf(r, "node.tests")).toEqual(ruleOf(resolveOk(), "node.tests"));
    expect(r.waivers).toEqual([]);
    expect(r.conflicts).toEqual([
      { ruleId: "node.tests", level: "project", attempted: "waiver", reason: "expired" },
    ]);
  });
  it("expired the day before now, valid on the day itself: depends on `now` only", () => {
    const w = waiver("node.tests", { expires: "2026-10-31" });
    expect(ruleIds(withWaiver(w, { now: "2026-10-31" }))).not.toContain("node.tests");
    expect(ruleIds(withWaiver(w, { now: "2026-11-01" }))).toContain("node.tests");
  });
  it("on an unknown rule: unknown-rule conflict", () => {
    const r = withWaiver(waiver("nope.nothing"));
    expect(r.conflicts).toEqual([
      { ruleId: "nope.nothing", level: "project", attempted: "waiver", reason: "unknown-rule" },
    ]);
  });
  it("on a locked rule: locked conflict, rule unchanged", () => {
    const r = withWaiver(waiver("global.secrets"));
    expect(r.conflicts).toEqual([
      { ruleId: "global.secrets", level: "project", attempted: "waiver", reason: "locked" },
    ]);
    expect(ruleOf(r, "global.secrets")).toEqual(ruleOf(resolveOk(), "global.secrets"));
  });
  it("without `expires`: refused (waiver.missing-expires), never applied", () => {
    const { expires: _expires, ...bare } = waiver("node.tests");
    const r = resolveEffectiveRules(
      input({ layers: [layer("project", { waivers: [bare as never] })] }),
    );
    expect(r).toMatchObject({ ok: false, error: { code: "waiver.missing-expires" } });
  });
  it("malformed `expires`: refused (waiver.invalid-expires)", () => {
    const bad = waiver("node.tests", { expires: "dans 3 mois" });
    const r = resolveEffectiveRules(input({ layers: [layer("project", { waivers: [bad] })] }));
    expect(r).toMatchObject({ ok: false, error: { code: "waiver.invalid-expires" } });
  });
});
