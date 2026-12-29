import {
  type Decision,
  field,
  type PromptMessage,
  partsOf,
  resultOf,
  textOf,
} from "./simulated-prompt.ts";

/** The ids of the open page's subject, from the last context block (`Open item: group=reservation; proposal=F-016`). */
function subjectOf(context: string): Record<string, string> {
  const lines = [...context.matchAll(/^Open item: (.+)$/gm)];
  const line = lines.at(-1)?.[1] ?? "";
  return Object.fromEntries(
    line.split("; ").flatMap((pair) => {
      const at = pair.indexOf("=");
      return at > 0 ? [[pair.slice(0, at), pair.slice(at + 1)]] : [];
    }),
  );
}

interface GroupItem {
  readonly id: string;
  readonly title: string;
  readonly state: string;
  readonly reason?: string | null;
}

/** The output of the last `functional_reviewGroups` call of this turn. */
function groupsRead(prompt: readonly PromptMessage[]): { items: GroupItem[] } | undefined {
  for (const message of [...prompt].reverse()) {
    if (message.role === "user") return undefined;
    if (message.role !== "tool") continue;
    for (const part of partsOf(message)) {
      const { toolName, value } = resultOf(part);
      const result = value as { status?: string; output?: { items?: GroupItem[] } } | undefined;
      if (toolName === "functional_reviewGroups" && result?.status === "done") {
        return { items: result.output?.items ?? [] };
      }
    }
  }
  return undefined;
}

/**
 * The simulated Koklo beside the Review (KO-505), with the page's subject in its context block. Asked "why" on a group
 * page, it reads the group's proposals (`functional_reviewGroups`), attaches two chips (`koklo_suggest`: show the idea's
 * sentence, and accept the proposals left, prepared as a card), then answers from the proposals' reasons. Undefined
 * for anything else, which the general simulation answers.
 */
export function decideForReview(
  prompt: readonly PromptMessage[],
  tools: ReadonlySet<string>,
  context: string,
): Decision | undefined {
  if (field(context, "Open app") !== "review") return undefined;
  const french = /^Language: fr/m.test(context);
  const projectId = field(context, "Project id");
  const { group } = subjectOf(context);
  const asked = [...prompt].reverse().find((message) => message.role === "user");
  if (!projectId || !group || !/pourquoi|why/i.test(textOf(asked))) return undefined;
  const last = prompt.at(-1);
  const read = groupsRead(prompt);
  if (last?.role !== "tool") {
    if (!tools.has("functional_reviewGroups")) return undefined;
    return { kind: "tool", name: "functional_reviewGroups", input: { projectId, group } };
  }
  if (!read) return undefined;
  const lastTool = resultOf(partsOf(last).at(-1) ?? { type: "" }).toolName;
  if (lastTool === "functional_reviewGroups" && tools.has("koklo_suggest")) {
    const left = read.items.filter((item) => item.state === "to_review").length;
    const show = french ? "Montrer la phrase de l’idée" : "Show the idea’s sentence";
    return {
      kind: "tool",
      name: "koklo_suggest",
      input: {
        projectId,
        suggestions: [
          { label: show, say: show },
          ...(left > 0
            ? [
                {
                  label: french ? `Accepter les ${left}` : `Accept the ${left}`,
                  tool: "functional_acceptGroup",
                  input: { projectId, group },
                },
              ]
            : []),
        ],
      },
    };
  }
  const reasons = read.items.map(
    (item) =>
      `${item.id} · ${item.title} : ${item.reason ?? (french ? "pas de raison notée" : "no reason kept")}`,
  );
  const head = french
    ? "Chacune vient d’une phrase de l’idée publiée."
    : "Each one comes from a sentence of the published idea.";
  return { kind: "text", slow: false, text: [head, ...reasons].join(" ") };
}
