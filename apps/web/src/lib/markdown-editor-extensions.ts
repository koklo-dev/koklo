import { TableKit } from "@tiptap/extension-table";
import { TaskList } from "@tiptap/extension-task-list";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { EditorTaskItem } from "../components/editor-task-item.tsx";
import type { MarkdownFlavour } from "./markdown-text.ts";

/** Seuls http et https sont des liens ; tout autre schéma (javascript:, data:, vbscript:) est neutralisé. */
export const isSafeLinkUri = (uri: string): boolean => /^https?:\/\//i.test(uri.trim());

/**
 * Extensions de l'éditeur partagé (ADR 0019) : un jeu restreint (titres, gras, italique, lien, listes, tâches,
 * tableau, citation, séparateur). Aucune image, aucun HTML brut : le contenu hostile n'a aucun nœud où se loger. Le
 * Markdown est la seule forme enregistrée. Les documents de la spec ajoutent le code, le texte barré et tous les
 * niveaux de titre, pour ne rien perdre de ce qu'ils contiennent déjà (TK-115l).
 */
export function markdownExtensions(flavour: MarkdownFlavour) {
  const idea = flavour === "idea";
  return [
    StarterKit.configure({
      heading: { levels: idea ? [2, 3] : [1, 2, 3, 4, 5, 6] },
      ...(idea ? { code: false, codeBlock: false, strike: false } : {}),
      underline: false,
      link: {
        openOnClick: false,
        autolink: false,
        isAllowedUri: (url: string) => isSafeLinkUri(url),
        HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
      },
    }),
    TaskList,
    EditorTaskItem.configure({ nested: false }),
    TableKit.configure({ table: { resizable: false } }),
    Markdown,
  ];
}
