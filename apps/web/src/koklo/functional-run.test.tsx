import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";

const callOperation = vi.fn();
const openApp = vi.fn();
vi.mock("../lib/api.ts", () => ({ callOperation }));
vi.mock("@koklo/shell", () => ({ useShell: () => ({ openApp }) }));

const { FunctionalNext, FunctionalQuestions } = await import("./functional-run.tsx");

const PROJECT = "11111111-1111-4111-8111-111111111111";
const note = vi.fn();
const draw = (node: React.ReactNode) => render(<LocaleProvider locale="fr">{node}</LocaleProvider>);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("what Koklo offers after its proposal (KO-405)", () => {
  it("goes further on the run, tells the window and opens it", async () => {
    callOperation.mockResolvedValue({ runId: "r" });
    const told = vi.fn();
    window.addEventListener("koklo:functional-proposal", told);
    draw(<FunctionalNext projectId={PROJECT} runId="r1" onNote={note} />);
    fireEvent.click(screen.getByRole("button", { name: "Aller plus loin" }));
    await waitFor(() => expect(openApp).toHaveBeenCalledWith("functional"));
    expect(callOperation).toHaveBeenCalledWith("functional.propose", {
      projectId: PROJECT,
      mode: "further",
      runId: "r1",
    });
    expect(told).toHaveBeenCalled();
    expect(screen.queryByRole("button")).toBeNull();
    window.removeEventListener("koklo:functional-proposal", told);
  });

  it("stops there on C’est suffisant, with no call", () => {
    draw(<FunctionalNext projectId={PROJECT} runId="r1" onNote={note} />);
    fireEvent.click(screen.getByRole("button", { name: "C’est suffisant" }));
    expect(note).toHaveBeenCalledWith("Très bien. Les propositions restent à relire.");
    expect(callOperation).not.toHaveBeenCalled();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says why it could not carry on, and keeps the choice", async () => {
    callOperation.mockRejectedValue(new Error("down"));
    draw(<FunctionalNext projectId={PROJECT} runId="r1" onNote={note} />);
    fireEvent.click(screen.getByRole("button", { name: "Aller plus loin" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Réessayez");
    expect(screen.getByRole("button", { name: "Aller plus loin" })).toBeTruthy();
  });

  it("sends the answers the person gave to its questions", async () => {
    callOperation.mockResolvedValue({ runId: "r1" });
    draw(
      <FunctionalQuestions
        projectId={PROJECT}
        runId="r1"
        questions={["Un acompte ?", "Des rappels ?"]}
        onNote={note}
      />,
    );
    fireEvent.change(screen.getByLabelText("Des rappels ?"), { target: { value: "Par SMS." } });
    fireEvent.click(screen.getByRole("button", { name: "Répondre" }));
    await waitFor(() => expect(note).toHaveBeenCalled());
    expect(callOperation).toHaveBeenCalledWith("functional.propose", {
      projectId: PROJECT,
      mode: "resume",
      runId: "r1",
      answers: ["", "Par SMS."],
    });
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
