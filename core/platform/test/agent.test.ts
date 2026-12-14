import { describe, expect, it } from "vitest";
import { AgentToolResult, CONFIRMATION_CARD_ACTIONS, confirmationCardOf } from "../src/agent.ts";

const card = {
  type: "confirmation",
  confirmationId: "7f9c1a52-3b8e-4c1d-9a0e-2f4b6c8d0e1f",
  operationId: "example.seal",
  summary: "Seals the greetings of a project for good.",
  input: { projectId: "1b2c3d4e-5f60-4718-8293-a4b5c6d7e8f9", name: "Awa" },
  status: "pending",
  expiresAt: "2026-12-15T10:00:00.000Z",
  messageKey: "kit.confirmation.card",
  ...CONFIRMATION_CARD_ACTIONS,
};

describe("the Koklo agent's tool results (KO-005)", () => {
  it("gives the conversation the card of a confirmation request", () => {
    const result = { status: "confirmation", card, message: "Approve it in Koklo." };

    expect(AgentToolResult.parse(result)).toEqual(result);
    expect(confirmationCardOf(result)).toEqual(card);
  });

  it("shows no card for an output, a refusal or anything else", () => {
    const refusal = {
      status: "error",
      error: { code: "FORBIDDEN", key: "kit.error.confirmationDenied", params: {} },
      message: "Refused.",
    };
    expect(confirmationCardOf({ status: "done", output: { sealed: true } })).toBeUndefined();
    expect(confirmationCardOf(refusal)).toBeUndefined();
    expect(confirmationCardOf({ status: "confirmation", card: { ...card, approve: "x.y" } })).toBe(
      undefined,
    );
    expect(confirmationCardOf("sealed")).toBeUndefined();
  });

  it("names the screen operations its buttons call", () => {
    expect(CONFIRMATION_CARD_ACTIONS).toEqual({
      approve: "agents.approveConfirmation",
      deny: "agents.denyConfirmation",
    });
  });
});
