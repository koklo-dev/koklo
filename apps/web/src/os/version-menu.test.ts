import type { Translate } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { type DeskVersions, stateWordOf, versionsTileOf } from "./version-menu.ts";

const t = ((key: string, params?: Record<string, unknown>) =>
  params ? `${key} ${JSON.stringify(params)}` : key) as Translate;

const list = (accepted: boolean): DeskVersions => ({
  versions: [
    { number: "0.1.0", state: "acceptance", current: true, content: { planned: 0 }, accepted },
    { number: "0.2.0", state: "framing", current: false, content: { planned: 2 } },
  ],
  canManage: true,
  followed: "0.1.0",
});

describe("the words of a version in acceptance (KO-1012)", () => {
  it("say in acceptance, then acceptance signed once the client signed its report", () => {
    expect(stateWordOf(t, "acceptance")).toBe("versions.state.acceptance");
    expect(stateWordOf(t, "acceptance", true)).toBe("versions.state.accepted");
    expect(stateWordOf(t, "framing", true)).toBe("versions.state.framing");
    expect(stateWordOf(t, "unknown")).toBe("unknown");
    expect(versionsTileOf(t, list(true))?.line).toBe(
      'versions.tile.line {"version":"0.1.0","state":"versions.state.accepted"}',
    );
    expect(versionsTileOf(t, list(false))?.line).toBe(
      'versions.tile.line {"version":"0.1.0","state":"versions.state.acceptance"}',
    );
  });
});
