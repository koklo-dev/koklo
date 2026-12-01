import { describe, expect, it } from "vitest";
import { settledChoice } from "./stack-settle.ts";

describe("settledChoice (TK-115e)", () => {
  const open = { status: "open", recommended: "Brevo", options: ["Brevo", "Twilio"] };

  it("un choix à trancher recommandé est tranché sur la recommandation", () => {
    expect(settledChoice("stack", open)).toEqual({ ...open, status: "chosen", choice: "Brevo" });
  });

  it.each([
    ["sans recommandation", "stack", { status: "open", options: ["A", "B"] }],
    ["déjà choisi", "stack", { ...open, status: "chosen", choice: "Twilio" }],
    ["un autre type", "op", open],
  ])("%s : rien à changer", (_case, kind, payload) => {
    expect(settledChoice(kind, payload)).toBeNull();
  });
});
