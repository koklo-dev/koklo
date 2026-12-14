import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LiveAnnouncer, StreamedText } from "./announcer.tsx";

const region = () => screen.getByRole("status");

describe("LiveAnnouncer and StreamedText", () => {
  it("keeps a polite region on the page before anything is said", () => {
    render(<LiveAnnouncer>{null}</LiveAnnouncer>);
    expect(region().getAttribute("aria-live")).toBe("polite");
    expect(region().textContent).toBe("");
  });

  it("says a streamed answer once, whole, when it is complete", () => {
    const { rerender } = render(
      <LiveAnnouncer>
        <StreamedText text="Trois" streaming />
      </LiveAnnouncer>,
    );
    expect(region().textContent).toBe("");
    expect(screen.getByText("Trois").getAttribute("aria-busy")).toBe("true");
    rerender(
      <LiveAnnouncer>
        <StreamedText text="Trois risques" streaming />
      </LiveAnnouncer>,
    );
    expect(region().textContent).toBe("");
    rerender(
      <LiveAnnouncer>
        <StreamedText text="Trois risques relevés." streaming={false} />
      </LiveAnnouncer>,
    );
    expect(region().textContent?.trim()).toBe("Trois risques relevés.");
    expect(screen.getAllByText(/Trois risques relevés/)[0]?.getAttribute("aria-busy")).toBeNull();
  });

  it("does not say an answer that was already complete when shown", () => {
    render(
      <LiveAnnouncer>
        <StreamedText text="Réponse d’hier" streaming={false} />
      </LiveAnnouncer>,
    );
    expect(region().textContent).toBe("");
  });
});
