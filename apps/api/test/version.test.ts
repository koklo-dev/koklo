import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Database } from "@koklo/db";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import type { ApiDeps } from "../src/deps.ts";
import { releaseVersion } from "../src/version.ts";

/**
 * KO-309: production's `/health` answers the version of the tag. The version comes from `version.txt`, which
 * release-please keeps in step with its manifest, so the tag `v0.1.0` builds an image that answers `0.1.0`.
 */

const root = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

describe("the release version", () => {
  it("is the content of the nearest version.txt above the code", () => {
    const folder = mkdtempSync(join(tmpdir(), "koklo-version-"));
    writeFileSync(join(folder, "version.txt"), "0.1.0\n");
    mkdirSync(join(folder, "apps/api/src"), { recursive: true });
    expect(releaseVersion({}, join(folder, "apps/api/src"))).toBe("0.1.0");
  });

  it("can be given by KOKLO_VERSION, which wins over the file", () => {
    expect(releaseVersion({ KOKLO_VERSION: " 9.9.9 " })).toBe("9.9.9");
  });

  it("says unknown, not a made-up number, when there is no file", () => {
    expect(releaseVersion({}, mkdtempSync(join(tmpdir(), "koklo-no-version-")))).toBe("unknown");
  });

  it("is the version release-please keeps in its manifest", () => {
    const manifest = JSON.parse(readFileSync(root(".release-please-manifest.json"), "utf8")) as {
      ".": string;
    };
    expect(readFileSync(root("version.txt"), "utf8").trim()).toBe(manifest["."]);
    expect(releaseVersion({})).toBe(manifest["."]);
  });
});

describe("GET /health", () => {
  const deps = { db: {} as Database } as unknown as ApiDeps;
  const app = createApp(deps, {
    authHandler: async () => new Response(null, { status: 204 }),
    authSecret: "unused",
    publicUrl: "http://koklo.test",
    loginMethods: { github: false, magicLink: true },
    devSignIn: async () => undefined,
    version: "0.1.0",
  } as unknown as Parameters<typeof createApp>[1]);

  it.each(["/health", "/api/health"])("%s answers ok and the version", async (path) => {
    const response = await app.request(path);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, version: "0.1.0" });
  });
});

describe("the first release", () => {
  const config = JSON.parse(readFileSync(root("release-please-config.json"), "utf8")) as {
    "release-type": string;
    "include-component-in-tag": boolean;
    "bump-minor-pre-major": boolean;
    packages: Record<
      string,
      { "release-as"?: string; "changelog-path"?: string; "initial-version"?: string }
    >;
  };

  it("sets the initial version to 0.1.0: the first tag is v0.1.0, not 1.0.0", () => {
    // Without tags release-please would propose 1.0.0 whatever `bump-minor-pre-major` says. `simple` keeps `version.txt` and CHANGELOG.md; no component in the tag means `vX.Y.Z`; before 1.0.0 a breaking
    // change bumps the minor, never to 1.0.0 by accident.
    expect(config["release-type"]).toBe("simple");
    expect(config["include-component-in-tag"]).toBe(false);
    expect(config["bump-minor-pre-major"]).toBe(true);
    expect(config.packages["."]?.["changelog-path"]).toBe("CHANGELOG.md");
    expect(config.packages["."]?.["initial-version"]).toBe("0.1.0");
  });

  it("does not pin a version by hand (a `Release-As` footer does, once, see docs/releases/README.md)", () => {
    expect(config.packages["."]?.["release-as"]).toBeUndefined();
  });
});
