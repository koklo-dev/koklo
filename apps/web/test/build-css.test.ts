// @vitest-environment node
import { join } from "node:path";
import { build, type Rolldown } from "vite";
import { describe, expect, it } from "vitest";

/**
 * The @koklo/ui tokens hold light-dark() and are resolved where they are used. If the production build lowers
 * light-dark() for older browsers, every token turns into two colours on :root, an invalid value: windows, the
 * Koklo tile and the page dots lose their colours in production only (they are fine under `vite dev`).
 */
describe("production stylesheet", () => {
  it("keeps light-dark() as written", async () => {
    const output = await build({
      root: join(import.meta.dirname, ".."),
      logLevel: "silent",
      build: { write: false },
    });
    const outputs = (Array.isArray(output) ? output : [output]) as Rolldown.RolldownOutput[];
    const css = outputs
      .flatMap((result) => result.output)
      .filter((file) => file.fileName.endsWith(".css"))
      .map((file) => (file.type === "asset" ? String(file.source) : ""))
      .join("\n");
    expect(css).toContain("--ko-raised:light-dark(");
    expect(css).not.toContain("--lightningcss-");
  }, 60_000);
});
