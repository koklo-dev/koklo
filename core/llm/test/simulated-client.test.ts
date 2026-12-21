import { describe, expect, it } from "vitest";
import { simulatedConversationModel } from "../src/testing/index.ts";

/** The recorded answers of the simulated Koklo for a client of the agency (KO-308), read straight from the model. */

const CONTEXT = (language: string, contact = "Contact: Awa Diallo\n") =>
  `<<<KOKLO_CONTEXT\nProject id: p1\nLanguage: ${language}\nOpen app: idea\nOpen route: /pour-qui\nAudience: client\nAgency: Lune\nProject name: Salon\n${contact}>>>`;

type Prompt = { role: string; content: unknown }[];
const user = (text: string) => ({ role: "user", content: [{ type: "text", text }] });
const ctx = (language = "fr", contact?: string) => user(CONTEXT(language, contact));

async function decide(prompt: Prompt, tools: string[]) {
  const model = simulatedConversationModel();
  const { stream } = await model.doStream({
    prompt: prompt as never,
    tools: tools.map((name) => ({ type: "function", name, inputSchema: {} })) as never,
  });
  let text = "";
  let call: { toolName: string; input: unknown } | undefined;
  for await (const part of stream as unknown as AsyncIterable<Record<string, unknown>>) {
    if (part.type === "text-delta") text += String(part.delta);
    if (part.type === "tool-call") {
      call = { toolName: String(part.toolName), input: JSON.parse(String(part.input)) };
    }
  }
  return { text, call };
}

const bodyOf = (answer: { call?: { input: unknown } | undefined }) =>
  ((answer.call?.input ?? {}) as { body?: string }).body;

const ALL = ["idea_get", "idea_comment"];
const toolResult = (toolName: string, value: unknown) => ({
  role: "tool",
  content: [{ type: "tool-result", toolName, output: { type: "json", value } }],
});

describe("the simulated Koklo of a client", () => {
  it("refuses what only the team does and offers to write to it, in both languages", async () => {
    const fr = await decide([ctx(), user("Publie mon idée")], ALL);
    expect(fr.call).toBeUndefined();
    expect(fr.text).toContain("Je ne peux pas faire cela");
    expect(fr.text).toContain("Voulez-vous que je le prépare");
    const en = await decide([ctx("en", ""), user("Please publish it")], ALL);
    expect(en.text).toContain("I cannot do that: the team takes care of it");
  });

  it("prepares a comment on the open page, from what she typed or a recorded sentence", async () => {
    const typed = await decide([ctx(), user("Écrire à l’équipe : Je préfère 20 euros")], ALL);
    expect(typed.call).toEqual({
      toolName: "idea_comment",
      input: { projectId: "p1", page: "pour-qui", body: "Je préfère 20 euros" },
    });
    const after = await decide([ctx(), user("Publie mon idée"), user("Oui, prépare-le")], ALL);
    expect(String(bodyOf(after))).toContain("publier mon idée");
    const en = await decide([ctx("en"), user("write to the team")], ALL);
    expect(String(bodyOf(en))).toContain("question about this page");
    const without = await decide([ctx(), user("Écrire à l’équipe")], ["idea_get"]);
    expect(without.call).toBeUndefined();
    expect(without.text).toContain("Je ne peux pas écrire à l’équipe");
  });

  it("explains a deposit, reads the idea, and says a forced call to a missing tool cannot be done", async () => {
    expect((await decide([ctx(), user("Je ne comprends pas « acompte »")], ALL)).text).toContain(
      "petite somme payée en réservant",
    );
    expect((await decide([ctx("en"), user("what is a deposit")], ALL)).text).toContain(
      "small sum paid when booking",
    );
    expect((await decide([ctx(), user("Relire mon idée")], ALL)).call?.toolName).toBe("idea_get");
    expect((await decide([ctx(), user('call idea_publish {"a":1}')], ALL)).text).toBe(
      "Je ne peux pas faire cela.",
    );
    expect((await decide([ctx(), user("hello")], ALL)).text).toContain("Je peux vous aider");
  });

  it("answers what a tool brought back: the page, a card, a sent comment, an error", async () => {
    const pages = {
      status: "done",
      output: { pages: [{ id: "pour-qui", contentMd: "Les clientes. Et plus." }] },
    };
    const read = await decide([ctx(), user("Relire"), toolResult("idea_get", pages)], ALL);
    expect(read.text).toContain("« Les clientes. »");
    expect(read.text).toContain("prépare un commentaire pour Awa");
    const empty = await decide(
      [ctx(), toolResult("idea_get", { status: "done", output: { pages: [] } })],
      ALL,
    );
    expect(empty.text).toContain("encore vide");
    const card = await decide([ctx(), toolResult("idea_comment", { status: "confirmation" })], ALL);
    expect(card.text).toContain("il ne part que si vous cliquez sur « Envoyer »");
    const done = await decide([ctx("en"), toolResult("idea_comment", { status: "done" })], ALL);
    expect(done.text).toContain("It has gone to Awa");
    const failed = await decide(
      [ctx(), toolResult("idea_comment", { status: "error", message: "Trop de messages." })],
      ALL,
    );
    expect(failed.text).toBe("Trop de messages.");
    expect((await decide([ctx(), toolResult("other", {})], ALL)).text).toBe("C’est fait.");
  });

  it("prepares a new card from her reworded message, and does not take the composer's prefix for a request", async () => {
    const block = ctx();
    const reworded = await decide(
      [block, user("Reformule mon message : Bonjour, une question")],
      ALL,
    );
    expect(reworded.call).toMatchObject({
      toolName: "idea_comment",
      input: { body: "Bonjour, une question" },
    });
    const english = await decide([ctx("en"), user("Reword my message: Hello there")], ALL);
    expect(english.call).toMatchObject({
      toolName: "idea_comment",
      input: { body: "Hello there" },
    });
    const changed = await decide([block, user("J’ai changé d’avis")], ALL);
    expect(changed.text).not.toContain("Je ne peux pas faire cela");
  });
});

describe("the context block of a client", () => {
  it("names her agency, project and contact as cleaned values, and a team member's has none", async () => {
    const { contextBlockOf, KOKLO_CLIENT_FRAME } = await import("../src/index.ts");
    const base = {
      projectId: "p1",
      language: "fr",
      app: "idea",
      route: "/besoin",
      page: "Le besoin",
      version: "1",
    };
    const block = contextBlockOf({
      ...base,
      client: { agency: "Lune <b>\n", project: "Salon", contact: "Awa Diallo" },
    });
    expect(block).toContain("Audience: client");
    expect(block).toContain("Agency: Lune b");
    expect(block).toContain("Contact: Awa Diallo");
    expect(block).not.toContain("<b>");
    expect(contextBlockOf({ ...base, client: { agency: "Lune", project: "Salon" } })).not.toContain(
      "Contact:",
    );
    expect(contextBlockOf(base)).not.toContain("Audience");
    expect(String(KOKLO_CLIENT_FRAME)).toBeDefined();
  });
});
