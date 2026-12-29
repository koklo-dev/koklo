import type { Translate } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import {
  ALL_VERSIONS_PAGE,
  type DeskVersions,
  NEW_VERSION_PAGE,
  stateWordOf,
  versionMenuOf,
  versionsTileOf,
} from "../src/os/version-menu.ts";

// The words are the Versions module's catalog's; here, which message and which values.
const t: Translate = (key, params) =>
  params ? `${String(key)} ${JSON.stringify(params)}` : String(key);

const LIST: DeskVersions = {
  versions: [
    { number: "0.1.0", state: "construction", current: true, content: { planned: 9 } },
    { number: "0.2.0", state: "framing", current: false, content: { planned: 2 } },
    { number: "0.3.0", state: "ideas", current: false, content: { planned: 0 } },
  ],
  canManage: true,
  followed: "0.2.0",
};

describe("the badge's menu (KO-603, board FinParMenu)", () => {
  it("lists the open versions with what is planned and their state, the followed one checked", () => {
    const menu = versionMenuOf(t, LIST, { follow: vi.fn(), open: vi.fn() });
    expect(menu.intro).toBe("versions.badge.intro");
    expect(menu.followed).toBe("0.2.0");
    expect(menu.items).toEqual([
      {
        id: "0.1.0",
        label: 'versions.trail.version {"version":"0.1.0"}',
        detail: 'versions.badge.planned {"count":9}',
        state: "versions.state.construction",
      },
      {
        id: "0.2.0",
        label: 'versions.trail.version {"version":"0.2.0"}',
        detail: 'versions.badge.planned {"count":2}',
        state: "versions.state.framing",
      },
      {
        id: "0.3.0",
        label: 'versions.trail.version {"version":"0.3.0"}',
        detail: 'versions.badge.planned {"count":0}',
        state: "versions.state.ideas",
      },
    ]);
  });

  it("leaves the delivered versions out", () => {
    const menu = versionMenuOf(
      t,
      {
        ...LIST,
        versions: [{ ...LIST.versions[0]!, state: "delivered" }, ...LIST.versions.slice(1)],
      },
      { follow: vi.fn(), open: vi.fn() },
    );
    expect(menu.items.map((item) => item.id)).toEqual(["0.2.0", "0.3.0"]);
  });

  it("follows the version picked, and opens all the versions or a new one", () => {
    const follow = vi.fn();
    const open = vi.fn();
    const menu = versionMenuOf(t, LIST, { follow, open });
    menu.onFollow("0.3.0");
    expect(follow).toHaveBeenCalledWith("0.3.0");
    expect(menu.actions?.map((action) => action.id)).toEqual(["all", "new"]);
    for (const action of menu.actions ?? []) action.onSelect();
    expect(open.mock.calls).toEqual([[ALL_VERSIONS_PAGE], [NEW_VERSION_PAGE]]);
  });

  it("offers no Nouvelle version to who may not open one", () => {
    const menu = versionMenuOf(
      t,
      { ...LIST, canManage: false },
      { follow: vi.fn(), open: vi.fn() },
    );
    expect(menu.actions?.map((action) => action.id)).toEqual(["all"]);
  });
});

describe("the Versions tile's line (board FinParBureauV2)", () => {
  it("says the followed version and its state", () => {
    expect(versionsTileOf(t, LIST)).toEqual({
      line: 'versions.tile.line {"version":"0.2.0","state":"versions.state.framing"}',
    });
  });

  it("says nothing for a project with no version", () => {
    expect(versionsTileOf(t, { ...LIST, versions: [], followed: null })).toBeUndefined();
  });

  it("keeps a state the catalog does not know as it is", () => {
    expect(stateWordOf(t, "archived")).toBe("archived");
  });
});
