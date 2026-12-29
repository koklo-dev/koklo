import { bindMessages } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import * as webMessages from "../generated/paraglide/messages/_index.js";
import {
  appStatusOf,
  projectBadge,
  projectBadgeTone,
  projectLine,
  STAGE_APPS,
} from "./project-stage.ts";

const fr = bindMessages(webMessages, "fr");
const en = bindMessages(webMessages, "en");

describe("what a project says of its version and stage (KO-107)", () => {
  it("says it as the boards do, under the tile and in the top bar", () => {
    expect(projectLine(fr, { version: "0.1.0", stage: "construction" })).toBe(
      "v0.1.0 · construction",
    );
    expect(projectLine(fr, { version: "1.2.0", stage: "delivery" })).toBe("v1.2.0 · en ligne");
    expect(projectBadge(fr, { version: "0.1.0", stage: "framing" })).toBe("v0.1.0 · en cadrage");
    expect(projectBadge(en, { version: "0.1.0", stage: "framing" })).toBe("v0.1.0 · in framing");
  });

  it("says a version with the client is to validate, in amber (KO-506)", () => {
    expect(projectBadge(fr, { version: "0.1.0", stage: "validation" })).toBe("v0.1.0 · à valider");
    expect(projectBadgeTone({ stage: "validation" })).toBe("waiting");
    expect(projectBadgeTone({ stage: "framing" })).toBeUndefined();
  });

  it("says nothing for the client side, who is told neither a version nor a stage", () => {
    expect(projectLine(fr, { version: null, stage: null })).toBeNull();
    expect(projectBadge(fr, { version: null, stage: null })).toBeNull();
  });

  it("marks the installed apps of the project's stage as current, and nothing for the client side", () => {
    expect(
      appStatusOf({ version: "0.1.0", stage: "framing" }, ["features", "sync", "settings"]),
    ).toEqual({ features: { current: true } });
    expect(appStatusOf({ version: "0.1.0", stage: "idea" }, ["features"])).toEqual({});
    expect(appStatusOf({ version: null, stage: null }, ["features"])).toEqual({});
    expect(appStatusOf(undefined, ["features"])).toEqual({});
  });

  it("names the apps of every stage", () => {
    for (const apps of Object.values(STAGE_APPS)) expect(apps.length).toBeGreaterThan(0);
  });
});
