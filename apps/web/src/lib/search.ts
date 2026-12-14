/**
 * A link copied from an HTML page or an e-mail can keep its ampersands escaped (`?p=…&amp;w=features`): the browser
 * then reads `amp;w` instead of `w`. Read those keys as the plain ones so the link still opens its windows.
 */
export function unescapeSearchKeys(search: Record<string, unknown>): Record<string, unknown> {
  const plain: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(search)) {
    const name = key.replace(/^(?:amp;)+/, "");
    if (!(name in plain) || name === key) plain[name] = value;
  }
  return plain;
}
