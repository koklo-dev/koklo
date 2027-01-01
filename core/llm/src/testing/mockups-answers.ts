/**
 * The simulated answer to Koklo drawing a screen (KO-805, `mockups.draw`, `trace.purpose` `koklo-draft`), so the
 * development stack and the journeys draw a screen without a key: one page per support the data lists, computed from the
 * framed data (the sheet, the charte, the criteria, the supports, the next screen), in French like the rest of the demo
 * world. It uses only the charte's colours and fonts, writes every text of the sheet, marks every criterion and state,
 * and links the main button to the next screen, so Koklo's check passes: board FinMaquettesADessiner's S-06 "Paiement
 * de l'acompte" comes out with its deposit, its reassurances and "Payer 10 €".
 */

/** The phrase of the drawing's instructions (`modules/mockups/src/agent/instructions.ts`) the fake recognises. */
export const DRAWING_INSTRUCTIONS_MARK = "You draw the mockup of one screen";

interface Sheet {
  readonly id: string;
  readonly title: string;
  readonly purpose: string;
  readonly journey: string;
  readonly texts: string[];
  readonly states: string[];
  readonly colors: string[];
  readonly titles: { font: string; fallback: string };
  readonly text: { font: string; fallback: string };
  readonly criteria: { id: string; text: string }[];
  readonly supports: { id: string; width: number }[];
  readonly next: string | null;
}

/** The salon's charte, when the data gives none: Prune, Rose poudré, Crème, Or, Encre. */
const SALON = ["#4a2545", "#f3d9d6", "#fbf6f1", "#c08a3e", "#1d1b1f"];

/** The lines of a `## heading` list in the data, up to the next blank line or heading. */
function listUnder(data: string, heading: string): string[] {
  const start = data.indexOf(`${heading}\n`);
  if (start === -1) return [];
  const lines: string[] = [];
  for (const line of data.slice(start + heading.length + 1).split("\n")) {
    if (!line.startsWith("- ")) break;
    lines.push(line.slice(2).trim());
  }
  return lines;
}

const face = (data: string, role: string, fallback: { font: string; fallback: string }) => {
  const found = new RegExp(`^- ${role}: "([^"]+)", fallback ([^,\\n]+)`, "m").exec(data);
  return found ? { font: found[1] as string, fallback: (found[2] as string).trim() } : fallback;
};

export function sheetOf(data: string): Sheet {
  const screen = /^# Screen (S-\d+) · (.+)$/m.exec(data);
  const colors = listUnder(data, "## Colours").flatMap((line) => {
    const hex = /#[0-9a-fA-F]{6}\b/.exec(line);
    return hex ? [hex[0].toLowerCase()] : [];
  });
  const supports = listUnder(data, "# Supports to draw, the main one first").flatMap((line) => {
    const found = /^(phone|desktop|tablet): (\d+) px/.exec(line);
    return found ? [{ id: found[1] as string, width: Number(found[2]) }] : [];
  });
  const none = (items: string[]) => items.filter((item) => !item.startsWith("("));
  return {
    id: screen?.[1] ?? "S-01",
    title: screen?.[2]?.trim() ?? "Écran",
    purpose: /^Purpose: (.+)$/m.exec(data)?.[1]?.replace("(none written)", "").trim() ?? "",
    journey: /^Journey: (.+)$/m.exec(data)?.[1]?.replace("(none)", "").trim() ?? "",
    texts: none(listUnder(data, "## Exact texts, in reading order")),
    states: none(listUnder(data, "## States to code")),
    colors: colors.length >= 5 ? colors : SALON,
    titles: face(data, "Titles", { font: "Fraunces", fallback: "Georgia" }),
    text: face(data, "Text", { font: "Inter", fallback: "system-ui" }),
    criteria: [...data.matchAll(/^- (F-\d+\.\d+): (.+)$/gm)].map((match) => ({
      id: match[1] as string,
      text: (match[2] as string).trim(),
    })),
    supports:
      supports.length > 0
        ? supports
        : [
            { id: "phone", width: 390 },
            { id: "desktop", width: 1440 },
          ],
    next: /^# Neighbouring screen (S-\d+) · .+\(the screen after\)/m.exec(data)?.[1] ?? null,
  };
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const CHECK = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" fill="currentColor"/></svg>`;

/** One support's page: the sheet's title and purpose, the amount when it says one, its criteria, texts and states. */
function pageOf(sheet: Sheet, support: { id: string; width: number }): string {
  const [action, selection, page, detail, ink] = sheet.colors as [
    string,
    string,
    string,
    string,
    string,
  ];
  const wide = support.width >= 900;
  const amount = /(\d+(?:[,.]\d+)?)\s?€/.exec(sheet.purpose)?.[1] ?? null;
  const cta = amount ? `Payer ${amount} €` : "Continuer";
  const criteria = sheet.criteria
    .map(
      (criterion, index) =>
        `<li class="reassure" data-k="criterion-${index + 1}" data-criterion="${criterion.id}">${CHECK}<span>${escapeHtml(
          criterion.text,
        )}</span></li>`,
    )
    .join("\n      ");
  const texts = sheet.texts
    .map((text, index) => `<p class="text" data-k="text-${index + 1}">${escapeHtml(text)}</p>`)
    .join("\n      ");
  const states = sheet.states
    .map(
      (state) =>
        `<p class="state" data-k="state-${slug(state)}" data-state="${slug(state)}">${escapeHtml(state)}</p>`,
    )
    .join("\n      ");
  const summary = amount
    ? `<div class="amount" data-k="amount"><span>Acompte à régler</span><strong>${amount} €</strong></div>
      <div class="card" data-k="card"><span class="label">Carte bancaire</span><span class="input">4242 4242 4242 4242</span></div>`
    : "";
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${support.width}">
<title>${escapeHtml(`${sheet.id} · ${sheet.title}`)}</title>
<style>
:root {
  --action: ${action};
  --selection: ${selection};
  --page: ${page};
  --detail: ${detail};
  --ink: ${ink};
  --font-titres: "${sheet.titles.font}", ${sheet.titles.fallback}, serif;
  --font-texte: "${sheet.text.font}", ${sheet.text.fallback}, sans-serif;
}
* { box-sizing: border-box; }
html, body { margin: 0; }
body { background: var(--page); color: var(--ink); font-family: var(--font-texte); font-size: ${wide ? 17 : 16}px; line-height: 1.5; }
.page { display: flex; flex-direction: column; gap: 20px; max-width: ${wide ? 560 : support.width}px; margin: 0 auto; padding: ${wide ? "72px 0" : "28px 24px"}; }
.journey { font-size: 14px; color: var(--action); border-bottom: 2px solid var(--detail); align-self: flex-start; }
h1 { margin: 0; font-family: var(--font-titres); font-weight: 400; font-size: ${wide ? 40 : 30}px; line-height: 1.15; }
.purpose { margin: 0; }
.amount { display: flex; justify-content: space-between; align-items: baseline; padding: 16px 18px; border-radius: 14px; background: var(--selection); }
.amount strong { font-family: var(--font-titres); font-weight: 400; font-size: 28px; color: var(--action); }
.card { display: flex; flex-direction: column; gap: 6px; }
.label { font-weight: 600; font-size: 15px; }
.input { padding: 12px 14px; border: 1px solid var(--ink); border-radius: 10px; background: #ffffff; }
ul { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }
.reassure { display: flex; gap: 10px; align-items: flex-start; font-size: 15px; }
.reassure svg { flex: none; margin-top: 2px; color: var(--action); }
.text, .state { margin: 0; }
.state { padding: 10px 12px; border-radius: 10px; border: 1px solid var(--action); color: var(--action); }
.cta { display: block; width: 100%; padding: 15px 18px; border: 0; border-radius: 12px; background: var(--action); color: var(--page); font: inherit; font-weight: 600; text-align: center; }
</style>
</head>
<body>
  <main class="page" data-k="page">
    ${sheet.journey ? `<span class="journey" data-k="journey">${escapeHtml(sheet.journey)}</span>` : ""}
    <h1 data-k="title">${escapeHtml(sheet.title)}</h1>
    ${sheet.purpose ? `<p class="purpose" data-k="purpose">${escapeHtml(sheet.purpose)}</p>` : ""}
    ${summary}
    ${criteria ? `<ul data-k="reassurances">\n      ${criteria}\n    </ul>` : ""}
    ${texts}
    ${states}
    <a class="cta" data-k="cta"${sheet.next ? ` data-goto="${sheet.next}"` : ""}>${escapeHtml(cta)}</a>
  </main>
</body>
</html>`;
}

/** The drawing answered for the framed data (the prompt's `user` text). */
export function drawingFor(data: string): { documents: Record<string, string>; summary: string } {
  const sheet = sheetOf(data);
  return {
    documents: Object.fromEntries(
      sheet.supports.map((support) => [support.id, pageOf(sheet, support)]),
    ),
    summary: `${sheet.title}, sur ${sheet.supports.length > 1 ? "téléphone et ordinateur" : "téléphone"}.`,
  };
}
