import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WindowPane, WindowPaneContext } from "./window-pane.tsx";

afterEach(cleanup);

const PANE = "Koklo";
const ANSWER = "prepares";

describe("a screen's contextual pane (rule one window, one block)", () => {
  it("draws in its window's end column, not where the screen renders it", () => {
    const column = document.createElement("div");
    document.body.append(column);
    render(
      <WindowPaneContext.Provider value={column}>
        <div data-testid="screen">
          <WindowPane>
            <aside aria-label={PANE}>{ANSWER}</aside>
          </WindowPane>
        </div>
      </WindowPaneContext.Provider>,
    );
    const pane = screen.getByRole("complementary", { name: PANE });
    expect(column.contains(pane)).toBe(true);
    expect(screen.getByTestId("screen").contains(pane)).toBe(false);
    column.remove();
  });

  it("renders in place outside a window", () => {
    render(
      <div data-testid="screen">
        <WindowPane>
          <aside aria-label={PANE}>{ANSWER}</aside>
        </WindowPane>
      </div>,
    );
    expect(
      screen.getByTestId("screen").contains(screen.getByRole("complementary", { name: PANE })),
    ).toBe(true);
  });
});
