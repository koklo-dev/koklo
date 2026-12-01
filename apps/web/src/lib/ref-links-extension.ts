import type { Node } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Extension } from "@tiptap/react";
import { REF_LINK_CLASS, refHrefOf, splitRefs } from "./spec-ref.ts";

/** Un identifiant cité dans un texte lu devient un lien ; jamais dans un bloc de code ni dans un lien déjà posé. */
function decorate(doc: Node, projectId: string): DecorationSet {
  const found: Decoration[] = [];
  doc.descendants((node, position) => {
    if (node.type.name === "codeBlock") return false;
    if (!node.isText || node.marks.some((mark) => mark.type.name === "link")) return true;
    for (const part of splitRefs(node.text ?? "")) {
      const href = part.ref ? refHrefOf(projectId, part.text) : null;
      if (!href) continue;
      const from = position + part.at;
      const attributes = { nodeName: "a", href, class: REF_LINK_CLASS, "data-ref": "" };
      found.push(Decoration.inline(from, from + part.text.length, attributes));
    }
    return true;
  });
  return DecorationSet.create(doc, found);
}

/** Liens vers la spec dans l'éditeur en lecture (TK-115k, TK-115l) : un décor, le Markdown n'en sait rien. */
export const refLinksExtension = (projectId: string) =>
  Extension.create({
    name: "refLinks",
    addProseMirrorPlugins: () => [
      new Plugin({ props: { decorations: (state) => decorate(state.doc, projectId) } }),
    ],
  });
