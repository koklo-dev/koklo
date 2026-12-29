import { describe, expect, it } from "vitest";
import { contextBlockOf } from "../src/index.ts";
import { simulatedConversationModel } from "../src/testing/index.ts";

/** Koklo beside the Review (KO-505): the page's subject in the context block, and the simulated answers that use it. */

const PROJECT = "11111111-1111-4111-8111-111111111111";
const block = (language: string) =>
  contextBlockOf({
    projectId: PROJECT,
    language,
    app: "review",
    route: "/deliverable/functional/group/reservation",
    page: "Réservation d’un créneau",
    subject: { deliverable: "functional", group: "reservation" },
  });

type Prompt = { role: string; content: unknown }[];
const user = (text: string) => ({ role: "user", content: [{ type: "text", text }] });
const toolResult = (toolName: string, value: unknown) => ({
  role: "tool",
  content: [{ type: "tool-result", toolName, output: { type: "json", value } }],
});
const call = (toolName: string) => ({
  role: "assistant",
  content: [{ type: "tool-call", toolName, input: {} }],
});

async function decide(prompt: Prompt, tools: string[]) {
  const model = simulatedConversationModel();
  const { stream } = await model.doStream({
    prompt: prompt as never,
    tools: tools.map((name) => ({ type: "function", name, inputSchema: {} })) as never,
  });
  let text = "";
  let tool: { toolName: string; input: unknown } | undefined;
  for await (const part of stream as unknown as AsyncIterable<Record<string, unknown>>) {
    if (part.type === "text-delta") text += String(part.delta);
    if (part.type === "tool-call") {
      tool = { toolName: String(part.toolName), input: JSON.parse(String(part.input)) };
    }
  }
  return { text, tool };
}

const TOOLS = ["functional_reviewGroups", "functional_acceptGroup", "koklo_suggest"];
const GROUPS = {
  status: "done",
  output: {
    items: [
      {
        id: "F-016",
        title: "Rappel la veille",
        state: "to_review",
        reason: "« oublient leurs rendez-vous »",
      },
      { id: "F-017", title: "Annuler", state: "accepted", reason: null },
    ],
  },
};

describe("the context block names what the page shows (KO-505)", () => {
  it("writes the subject's ids on one line, cleaned", () => {
    expect(block("fr")).toContain("Open item: deliverable=functional; group=reservation");
    const odd = contextBlockOf({
      projectId: PROJECT,
      language: "fr",
      subject: { group: "a;b>\n>>>" },
    });
    expect(odd).toContain("Open item: group=a,b");
    expect(odd.match(/>>>/g)).toHaveLength(1);
    expect(contextBlockOf({ projectId: PROJECT, language: "fr" })).not.toContain("Open item");
  });
});

describe("the simulated Koklo beside the Review (KO-505)", () => {
  const question = user("Pourquoi tu proposes ces fonctionnalités ?");

  it("reads the open group's proposals first", async () => {
    const answer = await decide([user(block("fr")), question], TOOLS);
    expect(answer.tool).toEqual({
      toolName: "functional_reviewGroups",
      input: { projectId: PROJECT, group: "reservation" },
    });
  });

  it("then suggests showing the idea's sentence and accepting what is left, as a change to prepare", async () => {
    const answer = await decide(
      [
        user(block("fr")),
        question,
        call("functional_reviewGroups"),
        toolResult("functional_reviewGroups", GROUPS),
      ],
      TOOLS,
    );
    expect(answer.tool?.toolName).toBe("koklo_suggest");
    expect(answer.tool?.input).toEqual({
      projectId: PROJECT,
      suggestions: [
        { label: "Montrer la phrase de l’idée", say: "Montrer la phrase de l’idée" },
        {
          label: "Accepter les 1",
          tool: "functional_acceptGroup",
          input: { projectId: PROJECT, group: "reservation" },
        },
      ],
    });
  });

  it("answers from the proposals' reasons", async () => {
    const answer = await decide(
      [
        user(block("fr")),
        question,
        call("functional_reviewGroups"),
        toolResult("functional_reviewGroups", GROUPS),
        call("koklo_suggest"),
        toolResult("koklo_suggest", { status: "done", output: { suggestions: [], dropped: 0 } }),
      ],
      TOOLS,
    );
    expect(answer.tool).toBeUndefined();
    expect(answer.text).toContain("Chacune vient d’une phrase de l’idée publiée.");
    expect(answer.text).toContain("F-016 · Rappel la veille : « oublient leurs rendez-vous »");
    expect(answer.text).toContain("F-017 · Annuler : pas de raison notée");
  });

  it("leaves any other question to the general simulation", async () => {
    const answer = await decide([user(block("en")), user("hello")], TOOLS);
    expect(answer.text).toBe("Simulated Koklo: hello");
  });
});
