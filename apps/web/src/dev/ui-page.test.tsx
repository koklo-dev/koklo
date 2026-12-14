import { render } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { UiPage } from "./ui-page.tsx";

/**
 * axe on the /dev/ui page, light and dark columns together. jsdom has no layout, so axe cannot measure colour
 * contrast here: core/ui/test/contrast.test.ts checks every token pair at 4.5:1 instead.
 */
describe("/dev/ui", () => {
  it("has no accessibility violation", async () => {
    const { container } = render(<UiPage />);
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    const violations = result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
    expect(result.passes.length).toBeGreaterThan(10);
    expect(violations).toEqual([]);
  });
});
