// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DecisionCard } from "./decision-card.tsx";
import { ReasonDialog } from "./reason-dialog.tsx";

afterEach(cleanup);

function Asking({
  onConfirm,
  maxLength,
}: {
  onConfirm(reason: string): Promise<void>;
  maxLength?: number;
}) {
  const [open, setOpen] = useState(true);
  return (
    <ReasonDialog
      {...(maxLength === undefined ? {} : { maxLength })}
      open={open}
      onOpenChange={setOpen}
      title="Set aside?"
      label="Why"
      confirmLabel="Set aside"
      cancelLabel="Cancel"
      closeLabel="Close"
      onConfirm={onConfirm}
      failed={() => "Not done."}
    />
  );
}

describe("ReasonDialog", () => {
  it("waits for a reason, stays with it on a failure, and closes once done", async () => {
    const onConfirm = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue(undefined);
    render(<Asking onConfirm={onConfirm} />);
    const user = userEvent.setup();
    const confirm = screen.getByRole("button", { name: "Set aside" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(screen.getByLabelText("Why"), " Not needed ");
    await user.click(confirm);
    expect((await screen.findByRole("alert")).textContent).toBe("Not done.");
    expect(onConfirm).toHaveBeenLastCalledWith("Not needed");
    await user.click(confirm);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("takes 200 characters by default, or the length it is given", () => {
    render(<Asking onConfirm={vi.fn()} />);
    expect(screen.getByLabelText("Why").getAttribute("maxlength")).toBe("200");
    cleanup();
    render(<Asking onConfirm={vi.fn()} maxLength={120} />);
    expect(screen.getByLabelText("Why").getAttribute("maxlength")).toBe("120");
  });
});

describe("DecisionCard", () => {
  it("shows the decision, its note and what can be done", () => {
    render(
      <DecisionCard icon="block" title="Set aside" note="It can come back." actions="Restore">
        By Awa.
      </DecisionCard>,
    );
    expect(screen.getByRole("heading", { name: "Set aside" })).toBeDefined();
    expect(screen.getByText("By Awa.")).toBeDefined();
    expect(screen.getByText("It can come back.")).toBeDefined();
  });
});
