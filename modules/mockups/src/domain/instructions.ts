/**
 * The drawing instructions (KO-804): what an agent reads before drawing a screen's mockup, in English, the agents'
 * language. `design.brief` gives them with the screen's sheet and `koklo design pull S-05` writes them in
 * `.koklo/screens/S-05/instructions.md`. They are the agent's side of `docs/guides/mockup-format.md` (the format, the
 * keys Koklo reads, what the sanitizer removes) and of the drawing session (report the steps, push). Pure.
 */

export interface InstructionsInput {
  /** `S-05`. */
  readonly screen: string;
  /** The supports kept for the version, the main one first, with their width in CSS px. */
  readonly supports: readonly { readonly id: string; readonly width: number }[];
}

/** The screen height the frame shows for each support (the guide's "as it first appears"). */
const HEIGHTS: Readonly<Record<string, number>> = { phone: 844, desktop: 990, tablet: 1024 };

export function drawingInstructions(input: InstructionsInput): string {
  const { screen } = input;
  const supports =
    input.supports.length > 0
      ? input.supports
      : [
          { id: "phone", width: 390 },
          { id: "desktop", width: 1440 },
        ];
  const files = supports.map((support) => `--${support.id} ${support.id}.html`).join(" ");
  return [
    `# Drawing ${screen}: instructions for the agent`,
    "",
    "You draw the mockup of one screen: one plain, static HTML document per support. The team reviews it in Koklo,",
    "the client validates it on her phone and her computer, and the coding agent later builds exactly what you drew.",
    "Read `brief.md` (or `brief.json`) first: the screen's purpose, its exact texts, its states to code, the data it",
    "shows, its features and their acceptance criteria, and the design system (the charte) it is drawn with.",
    "",
    "## The supports",
    "",
    ...supports.map(
      (support, index) =>
        `- \`${support.id}\`${index === 0 ? " (the main one)" : ""}: ${support.width} CSS px wide; the frame shows the first ${
          HEIGHTS[support.id] ?? 900
        } px, draw the screen as it first appears.`,
    ),
    "",
    "Write the real sizes at that width, never a scaled copy. Draw every support listed.",
    "",
    "## The document",
    "",
    "- A complete page: `<!doctype html><html><head>…</head><body>…</body></html>`, UTF-8, at most 512 KB per support.",
    "- Styles in one `<style>` block in the head and in `style` attributes. Declare the charte's tokens first, as CSS",
    '  variables named after them (`--prune: #4a2545; --font-titres: "Fraunces", Georgia, serif;`), and use them.',
    "- Colours: only the charte's colours, or lighter, darker or see-through versions of them, or greys. Fonts: only",
    "  the charte's fonts by their own name, with their fallback. Never load a font or anything else: no `@import`,",
    "  no external `url()`, no `<link>`.",
    "- Images only inside the document (`data:image/png;base64,…`) or inline `<svg>`. No external URL.",
    "- No script, no event attribute (`onclick`…), no `<iframe>`, no form action: the sanitizer removes them and the",
    "  revision says so. Links only to an anchor of the same page; a link to another screen is `data-goto`.",
    "- Use the sheet's exact texts, word for word, and realistic sample data in the client's language.",
    "",
    "## The keys Koklo reads",
    "",
    '- `data-k="cta"` on every meaningful element: a key unique in the document, kebab-case (`field-phone`, `total`).',
    "  The team retouches an element by its key and the client pins her words on it.",
    '- `data-criterion="F-007.2"` on the element that satisfies an acceptance criterion: the feature, a dot, the',
    "  criterion's position in the feature from 1 (several separated by spaces). Every criterion needs its element.",
    '- `data-state="telephone-mal-ecrit"` on an element that draws one of the sheet\'s states to code: its name, or',
    "  its slug (lower case, no accent, words joined by `-`). Draw every state, on any support.",
    '- `data-goto="S-06"` on an element that leads to another screen: "Jouer" plays the journey with it.',
    '- `data-component="Bouton principal"` on an element drawn as one of the charte\'s components, by its name: the',
    "  team sees it in the Retouche tab and can give an element another component.",
    "",
    "Koklo checks every revision when it is saved (the charte's colours and fonts, one element per criterion, every",
    "text of the sheet, every state drawn) and measures whether a text is cut or overlaps another. A warning does not",
    "block anything, but fix what it says and push again when you can.",
    "",
    "## The drawing session",
    "",
    'When the team pressed "Lancer le dessin" for your token, a session waits for you: `mockups_drawings` lists it.',
    "Report your steps as you go with `mockups_reportDrawing`, in the team's language, the whole list each time, each",
    'step `done`, `current` or `next` (for instance: "A lu la charte validée" done, "Dessine sur téléphone" current,',
    '"Puis sur ordinateur" next). The team sees them live. A session with no step for 30 minutes shows as silent.',
    "",
    "## A retouch",
    "",
    'When the session has a `retouch` (the team pressed "Envoyer à l\'agent" in the Retouche tab), it holds the',
    "person's request, the `data-k` of the element they selected (or none) and the revision to start from. Start from",
    "the current mockup (the HTML of each support in the brief, or the files `koklo design pull` wrote), change only",
    "what the request asks, keep every other element, text, key and style as it is, and push every support you changed.",
    "",
    "## Sending it",
    "",
    `Write the documents in \`.koklo/screens/${screen}/\` (\`${supports.map((support) => `${support.id}.html`).join("`, `")}\`) and run:`,
    "",
    "```",
    `koklo design push ${screen}`,
    "```",
    "",
    `or name the files: \`koklo design push ${screen} ${files}\`. Over MCP, call \`mockups_push\` with the HTML of`,
    'each support. The push ends the session, saves a new revision (the screen goes back to "À relire") and prints',
    "Koklo's check. A support you do not send keeps its previous document.",
    "",
  ].join("\n");
}
