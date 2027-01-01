/**
 * How the simulated architecture answer (KO-1310, `architecture-answers.ts`) reads the stack the Architecture module
 * listed in its prompt: the settled choices and the roles still to settle.
 */

/** Every string a prompt's text holds, whether it is plain or a JSON envelope of the framed data. */
function stringsOf(text: string): string[] {
  const found: string[] = [text];
  const walk = (value: unknown): void => {
    if (typeof value === "string") found.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value !== null && typeof value === "object") Object.values(value).forEach(walk);
  };
  try {
    walk(JSON.parse(text));
  } catch {
    // Plain text: read as is.
  }
  return found;
}

/**
 * The settled choices the Architecture module listed (`## The settled choices (one decision each)`, then
 * `- <id>: <role> → <choice>`), in order, each choice once.
 */
export function settledChoicesOf(text: string): { role: string; choice: string }[] {
  const choices: { role: string; choice: string }[] = [];
  for (const source of stringsOf(text)) {
    const block = source.split("## The settled choices (one decision each)\n")[1];
    if (!block) continue;
    for (const line of block.split("\n")) {
      const match = /^- [a-z0-9_-]+: (.+) → (.+)$/.exec(line);
      if (!match) break;
      const [, role = "", choice = ""] = match;
      if (!choices.some((known) => known.choice === choice)) choices.push({ role, choice });
    }
    if (choices.length > 0) break;
  }
  return choices;
}

/** The roles still to settle the Architecture module listed (`## Still to settle (no decision)`, then `- <id>: <role>`). */
export function openRolesOf(text: string): string[] {
  for (const source of stringsOf(text)) {
    const block = source.split("## Still to settle (no decision)\n")[1];
    if (!block) continue;
    const roles: string[] = [];
    for (const line of block.split("\n")) {
      const match = /^- [a-z0-9_-]+: (.+)$/.exec(line);
      if (!match) break;
      roles.push(match[1] ?? "");
    }
    return roles;
  }
  return [];
}
