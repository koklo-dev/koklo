import type { Editor } from "@tiptap/react";

/**
 * `idea` : pages de l'espace Idée, écrites aussi par le client (ADR 0019). `spec` : sections des documents de la spec
 * (TK-115l), où le code et les « <identifiant> » font partie du texte.
 */
export type MarkdownFlavour = "idea" | "spec";

const HTML_TAG = /<\/?(?!https?:)[a-zA-Z][^>]*>/g;
const LINK = /(!?)\[([^\]]*)\]\(\s*([^)\s]*)[^)]*\)/g;
const CALLOUT = /^(>\s*)\\\[!([A-Za-z]+)\\\]/gm;
/** Blocs et fragments de code : leur texte n'est jamais réécrit. */
const CODE = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`)/;
/** « < » qui ouvrirait une balise ou un commentaire HTML (une adresse `<https://…>` reste un lien). */
const TAG_START = /<(?!https?:)(?=[a-zA-Z/!?])/g;

const outsideCode = (markdown: string, change: (text: string) => string): string =>
  markdown
    .split(CODE)
    .map((part, index) => (index % 2 === 1 ? part : change(part)))
    .join("");

const inertLinks = (markdown: string): string =>
  markdown.replace(LINK, (whole, bang: string, text: string, url: string) => {
    if (bang) return text;
    return /^https?:\/\//i.test(url) ? whole : text;
  });

/**
 * Rend un Markdown inerte avant de le charger (ADR 0019) : le HTML brut perd ses balises (Idée) ou reste du texte
 * (spec), une image devient son texte alternatif, un lien dont l'adresse n'est pas http(s) devient son texte. Rien de
 * ce qui est enregistré ne peut ensuite s'exécuter, où que le contenu soit relu.
 */
export function sanitizeMarkdown(markdown: string, flavour: MarkdownFlavour = "idea"): string {
  if (flavour === "idea") return inertLinks(markdown.replace(HTML_TAG, ""));
  return outsideCode(markdown, (text) => inertLinks(text).replace(TAG_START, "&lt;"));
}

/** Charge un Markdown (rendu inerte) dans l'éditeur, sans déclencher d'enregistrement. */
export function loadMarkdown(editor: Editor, markdown: string, flavour: MarkdownFlavour = "idea") {
  editor.commands.setContent(sanitizeMarkdown(markdown, flavour), {
    contentType: "markdown",
    emitUpdate: false,
  });
}

/** En lecture, les titres d'une section passent sous le sien : « # » et « ## » s'affichent comme « ### ». */
export const demoteHeadings = (markdown: string): string =>
  outsideCode(markdown, (text) => text.replace(/^#{1,2}(?=[ \t])/gm, "###"));

/** Échappements que l'éditeur ajoute et dont le fichier n'a pas besoin : mots_composés, [crochets] et signes. */
const unescapeSpec = (text: string): string =>
  text
    .replace(/(?<=[\p{L}\p{N}])\\_(?=[\p{L}\p{N}])/gu, "_")
    .replace(/\\\[([^\][\\\n]*)\\\](?![([:])/g, "[$1]")
    .replace(/&lt;/g, "<")
    // Un « > » en début de ligne resterait une citation : il garde sa forme échappée.
    .replace(/(?<![\n]|^)&gt;/g, ">")
    .replace(/&amp;(?!(?:lt|gt|amp);)/g, "&");

/** Markdown du document : encadrés `> [!note]` non échappés, une seule ligne vide entre blocs, pas de blanc final. */
export function serializeMarkdown(editor: Editor, flavour: MarkdownFlavour = "idea"): string {
  const markdown = editor
    .getMarkdown()
    .replace(CALLOUT, "$1[!$2]")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/&nbsp;/g, "")
    .trim();
  return flavour === "spec" ? outsideCode(markdown, unescapeSpec) : markdown;
}
