/** What the simulated models read of a prompt, and what they decide (shared by the team's and the client's). */
export type Part = { readonly type: string; readonly [key: string]: unknown };
export type PromptMessage = { readonly role: string; readonly content: unknown };

export const partsOf = (message: PromptMessage | undefined): readonly Part[] =>
  message !== undefined && Array.isArray(message.content) ? (message.content as Part[]) : [];

export const textOf = (message: PromptMessage | undefined): string =>
  typeof message?.content === "string"
    ? message.content
    : partsOf(message)
        .filter((part) => part.type === "text")
        .map((part) => String(part.text ?? ""))
        .join("");

/** The JSON a tool result carried, whatever shape the SDK wrapped it in. */
export function resultOf(part: Part): { readonly toolName: string; readonly value: unknown } {
  const output = part.output as { readonly type?: string; readonly value?: unknown } | undefined;
  return { toolName: String(part.toolName ?? ""), value: output?.value };
}

/** What the simulated model decides for the prompt it was given: a tool call or the words of an answer. */
export type Decision =
  | { readonly kind: "text"; readonly text: string; readonly slow: boolean }
  | { readonly kind: "tool"; readonly name: string; readonly input: unknown };

export const field = (system: string, label: string): string | undefined =>
  new RegExp(`^${label}: (\\S+)`, "m").exec(system)?.[1];
