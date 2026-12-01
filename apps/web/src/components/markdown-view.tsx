"use client";

import { useRouter } from "next/navigation";
import { type MouseEvent, useMemo } from "react";
import { demoteHeadings } from "../lib/markdown-text.ts";
import { refLinksExtension } from "../lib/ref-links-extension.ts";
import { MarkdownEditorSurface, useMarkdownEditor } from "./markdown-editor.tsx";
import { isPlainClick, useRefProject } from "./spec-ref.tsx";

/**
 * Texte Markdown d'une section en lecture (TK-115l) : le rendu de l'éditeur partagé, sans saisie. Les identifiants
 * cités mènent à leur élément quand les liens sont ouverts (`RefLinks`).
 */
export function MarkdownView({ markdown }: { markdown: string }) {
  const projectId = useRefProject();
  const router = useRouter();
  const extensions = useMemo(() => (projectId ? [refLinksExtension(projectId)] : []), [projectId]);
  const { editor } = useMarkdownEditor({
    flavour: "spec",
    markdown: demoteHeadings(markdown),
    editable: false,
    extensions,
  });
  if (!editor) return null;
  const follow = (event: MouseEvent) => {
    const link = (event.target as HTMLElement).closest("a[data-ref]");
    if (!link || !isPlainClick(event)) return;
    event.preventDefault();
    router.push(link.getAttribute("href") ?? "");
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: délégation du clic des liens, atteignables au clavier eux-mêmes
    // biome-ignore lint/a11y/useKeyWithClickEvents: Entrée sur un lien déclenche ce même clic
    <div onClick={follow} className="spec-markdown">
      <MarkdownEditorSurface editor={editor} editable={false} />
    </div>
  );
}
