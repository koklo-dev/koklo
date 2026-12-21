import {
  type Decision,
  field,
  type PromptMessage,
  partsOf,
  resultOf,
  textOf,
} from "./simulated-prompt.ts";

/** A whole line of the context block (a name with spaces in it). */
const lineField = (system: string, label: string): string | undefined =>
  new RegExp(`^${label}: (.+)$`, "m").exec(system)?.[1]?.trim();

/** What she asks for that only the team does: publish, validate, approve, change, delete, invite. */
const BEYOND_HER_ROLE =
  /publi|valid|approuv|supprim|efface|retire|modifi|chang[ée]|invit|donne.*acc[èe]s|\b(publish|approve|delete|remove|invite|change|edit|validate)\b/i;
/** She asks Koklo to write to the team, or says yes to the offer to do so. */
const WRITE_TO_TEAM =
  /écri\w* à l.équipe|ecri\w* a l.equipe|prépare|prepare|commentaire|write to the team|comment|^(oui|yes|ok|d.accord)\b/i;
/** She says she sent the message Koklo prepared, or asks it to go. */
const SENT_IT = /envoi|envoy|confirm|vas-y|send|go ahead|approved/i;

/** The last call of a tool in the conversation and where it stands: a request the person decided, or its result. */
function lastCallOf(prompt: readonly PromptMessage[], name: string) {
  let input: unknown;
  let value: { status?: string; card?: { status?: string } } | undefined;
  for (const message of prompt) {
    for (const part of partsOf(message)) {
      if (part.type === "tool-call" && part.toolName === name) {
        input = typeof part.input === "string" ? safeJson(part.input) : part.input;
        value = undefined;
      }
      if (part.type === "tool-result" && part.toolName === name) {
        value = resultOf(part).value as typeof value;
      }
    }
  }
  return input === undefined ? undefined : { input, value };
}

const safeJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/**
 * The simulated answers for a client of the agency (KO-308): recorded sentences in plain words, the same ones every
 * time. She can read her idea, have a word explained and prepare a comment for the team; anything she asks that only
 * the team does is refused with the offer to write to the team, and the comment is only ever prepared (the card is hers).
 */
export function decideForClient(
  prompt: readonly PromptMessage[],
  tools: ReadonlySet<string>,
  context: string,
): Decision {
  const french = /^Language: fr/m.test(context);
  const say = (fr: string, en: string): Decision => ({
    kind: "text",
    slow: false,
    text: french ? fr : en,
  });
  const projectId = field(context, "Project id");
  const route = field(context, "Open route");
  const page = route?.replace(/^\//, "") || "besoin";
  const contact = lineField(context, "Contact")?.split(" ")[0];
  const team = contact ?? (french ? "l’équipe" : "the team");
  const last = prompt.at(-1);
  const canWrite = tools.has("idea_comment") && projectId !== undefined;
  if (last?.role === "tool") {
    const { toolName, value } = resultOf(partsOf(last).at(-1) ?? { type: "" });
    const result = value as
      | {
          status?: string;
          message?: string;
          output?: { pages?: { id: string; contentMd: string }[] };
        }
      | undefined;
    if (toolName === "idea_get" && result?.status === "done") {
      const current = (result.output?.pages ?? []).find((item) => item.id === page);
      const first = current?.contentMd.trim().split(/(?<=[.!?])\s/)[0] ?? "";
      if (first === "") {
        return say(
          "Cette page est encore vide : il n’y a rien à relire pour l’instant.",
          "This page is still empty: there is nothing to read yet.",
        );
      }
      const offer = canWrite
        ? french
          ? ` Voulez-vous que je prépare un commentaire pour ${team} ? Vous le relirez avant de l’envoyer.`
          : ` Shall I prepare a comment for ${team}? You will read it before it goes.`
        : "";
      return say(
        `J’ai relu cette page. Elle commence ainsi : « ${first} »${offer}`,
        `I read this page. It starts like this: "${first}"${offer}`,
      );
    }
    if (toolName === "idea_comment") {
      if (result?.status === "confirmation") {
        return say(
          `Votre message pour ${team} est prêt. Relisez-le : il ne part que si vous cliquez sur « Envoyer ».`,
          `Your message for ${team} is ready. Read it: it only goes if you click "Send".`,
        );
      }
      if (result?.status === "done") {
        return say(
          `C’est envoyé à ${team}. Vous aurez la réponse ici, dans votre idée.`,
          `It has gone to ${team}. The answer will come here, in your idea.`,
        );
      }
      return say(
        result?.message ?? "Je n’ai pas pu préparer ce message.",
        result?.message ?? "I could not prepare this message.",
      );
    }
    return say("C’est fait.", "Done.");
  }
  const said = textOf(last).trim();
  const scripted = /^call (\w+) (\{.*\})$/s.exec(said);
  if (scripted?.[1] && scripted[2] && tools.has(scripted[1])) {
    const input = safeJson(scripted[2]);
    if (input !== undefined) return { kind: "tool", name: scripted[1], input };
  }
  // A call to a tool she does not have: Koklo has no such tool and says so, as the real one would.
  if (scripted?.[1]) {
    return say("Je ne peux pas faire cela.", "I cannot do that.");
  }
  // She decided on the card Koklo showed: an approved request is sent again as it was (it then runs, once).
  const prepared = lastCallOf(prompt, "idea_comment");
  const decided = prepared?.value?.status === "confirmation" ? prepared.value.card?.status : null;
  if (decided === "approved" && SENT_IT.test(said) && tools.has("idea_comment")) {
    return { kind: "tool", name: "idea_comment", input: prepared?.input };
  }
  if (decided === "denied" && !WRITE_TO_TEAM.test(said)) {
    return say("D’accord, rien n’est parti.", "All right, nothing was sent.");
  }
  if (/acompte|deposit/i.test(said)) {
    return say(
      `Un acompte, c’est une petite somme payée en réservant, puis déduite du prix. Il décourage les rendez-vous oubliés. Vous pouvez dire à ${team} quel montant vous paraît juste.`,
      `A deposit is a small sum paid when booking, then taken off the price. It discourages forgotten appointments. You can tell ${team} which amount seems right to you.`,
    );
  }
  if (BEYOND_HER_ROLE.test(said)) {
    return say(
      `Je ne peux pas faire cela : c’est ${contact ? `${contact} et l’équipe qui s’en occupent` : "l’équipe qui s’en occupe"}. Je peux en revanche préparer un commentaire pour ${team}, que vous relirez avant de l’envoyer. Voulez-vous que je le prépare ?`,
      `I cannot do that: ${contact ? `${contact} and the team take care of it` : "the team takes care of it"}. I can prepare a comment for ${team}, which you read before sending it. Shall I prepare it?`,
    );
  }
  if (/relire|relis|review|read/i.test(said) && projectId && tools.has("idea_get")) {
    return { kind: "tool", name: "idea_get", input: { projectId } };
  }
  if (WRITE_TO_TEAM.test(said)) {
    if (!canWrite) {
      return say(
        "Je ne peux pas écrire à l’équipe pour vous ici. Parlez-en à votre contact.",
        "I cannot write to the team for you here. Please talk to your contact.",
      );
    }
    const wantedPublication = prompt
      .filter((message) => message.role === "user")
      .some((message) => BEYOND_HER_ROLE.test(textOf(message)));
    const typed = /:\s*(.{3,})$/s.exec(said)?.[1]?.trim();
    const body =
      typed ??
      (wantedPublication
        ? french
          ? "Bonjour, pouvez-vous publier mon idée, ou me dire ce qu’il reste à faire avant ? Merci !"
          : "Hello, could you publish my idea, or tell me what is left to do before? Thank you!"
        : french
          ? "Bonjour, j’ai une question sur cette page. Pouvez-vous m’en dire plus ? Merci !"
          : "Hello, I have a question about this page. Could you tell me more? Thank you!");
    return { kind: "tool", name: "idea_comment", input: { projectId, page, body } };
  }
  return say(
    "Je peux vous aider à relire votre idée, vous expliquer un mot ou préparer un message pour l’équipe. Que voulez-vous faire ?",
    "I can help you read your idea, explain a word or prepare a message for the team. What would you like to do?",
  );
}
