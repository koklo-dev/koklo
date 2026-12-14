import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DateTime,
  Duration,
  FormatProvider,
  isoDuration,
  Money,
  RelativeTime,
  useFormat,
} from "./format.tsx";

const NNBSP = " ";
const NBSP = " ";
const instant = "2026-03-03T13:00:00Z";

function Marie({ children }: { children: React.ReactNode }) {
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      {children}
    </FormatProvider>
  );
}

function Probe() {
  const format = useFormat();
  return <span>{`${format.locale} ${format.timeZone} ${format.number(1234.5)}`}</span>;
}

describe("formats on the screen (KO-023)", () => {
  afterEach(() => vi.useRealTimers());

  it("DateTime: the same instant for Marie in Paris and a reader in Toronto", () => {
    render(
      <>
        <Marie>
          <DateTime value={instant} />
        </Marie>
        <FormatProvider locale="en-US" timeZone="America/Toronto">
          <DateTime value={new Date(instant)} />
          <DateTime value={instant} part="time" />
        </FormatProvider>
      </>,
    );
    const marie = screen.getByText("3 mars 2026 à 14:00");
    expect(marie.tagName).toBe("TIME");
    expect(marie.getAttribute("datetime")).toBe("2026-03-03T13:00:00.000Z");
    expect(screen.getByText("Mar 3, 2026, 8:00 AM")).toBeTruthy();
    expect(screen.getByText("8:00 AM")).toBeTruthy();
  });

  it("RelativeTime: how long ago, with the exact date in its tooltip, refreshed every minute", () => {
    vi.useFakeTimers({ now: new Date("2026-03-03T13:05:00Z") });
    render(
      <Marie>
        <RelativeTime value={instant} />
        <RelativeTime value={instant} now="2026-03-03T13:05:00Z" style="short" />
      </Marie>,
    );
    const ago = screen.getByText("il y a 5 minutes");
    expect(ago.getAttribute("title")).toBe("3 mars 2026 à 14:00");
    // Testing Library folds no-break spaces into spaces to find a text; textContent keeps them.
    expect(screen.getByText("il y a 5 min").textContent).toBe(`il y a 5${NBSP}min`);
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText("il y a 6 minutes")).toBeTruthy();
  });

  it("Money and Duration", () => {
    render(
      <Marie>
        <Money value={{ amount: 123450, currency: "EUR" }} />
        <Duration seconds={5400} />
        <Duration seconds={90} style="narrow" />
      </Marie>,
    );
    expect(screen.getByText("1 234,50 €").textContent).toBe(`1${NNBSP}234,50${NBSP}€`);
    const duration = screen.getByText("1 heure et 30 minutes");
    expect(duration.textContent).toBe(`1${NBSP}heure et 30 minutes`);
    expect(duration.getAttribute("datetime")).toBe("PT1H30M");
    expect(screen.getByText("1min 30s")).toBeTruthy();
    expect(isoDuration(0)).toBe("PT0S");
    expect(isoDuration(3725)).toBe("PT1H2M5S");
  });

  it("useFormat: en and UTC outside a provider", () => {
    render(<Probe />);
    expect(screen.getByText("en UTC 1,234.5")).toBeTruthy();
  });
});
