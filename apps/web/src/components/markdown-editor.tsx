"use client";

import { Prose, ProseInvite } from "@koklo/ui";
import { type AnyExtension, type Editor, EditorContent, useEditor } from "@tiptap/react";
import { type ReactNode, useCallback, useEffect, useRef } from "react";
import type { AgentAction } from "../lib/idea-agent-labels.ts";
import { markdownExtensions } from "../lib/markdown-editor-extensions.ts";
import { loadMarkdown, type MarkdownFlavour, serializeMarkdown } from "../lib/markdown-text.ts";
import { EditorSelectionBubble, openToolbarOnShortcut } from "./editor-selection-toolbar.tsx";
import { EditorSlashMenu } from "./editor-slash-menu.tsx";

interface Options {
  flavour: MarkdownFlavour;
  /** Contenu à afficher : chargé à l'ouverture et à chaque changement. */
  markdown: string;
  editable: boolean;
  /** Nom accessible de la zone de saisie ; sans objet en lecture seule. */
  label?: string;
  /** Extensions propres à un écran (emplacements de l'agent, liens vers la spec). */
  extensions?: readonly AnyExtension[];
  onChange?: (markdown: string) => void;
  onBlur?: () => void;
}

/**
 * Éditeur Markdown partagé (TipTap, ADR 0019, TK-115l) : Markdown en entrée et en sortie, rien d'autre n'est
 * enregistré. `onChange` rend le texte chargé, à l'octet près, tant que ce que la personne voit n'a pas changé.
 */
export function useMarkdownEditor(options: Options) {
  const { flavour, markdown, editable, label, extensions = [] } = options;
  const handlers = useRef(options);
  handlers.current = options;
  const loaded = useRef<{ markdown: string | null; raw: string }>({ markdown: null, raw: "" });
  const editor = useEditor({
    extensions: [...markdownExtensions(flavour), ...extensions],
    content: "",
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: label
        ? {
            role: "textbox",
            "aria-label": label,
            "aria-multiline": "true",
            "aria-keyshortcuts": "Alt+F10",
          }
        : // Sans nom, TipTap poserait une zone de saisie anonyme sur un texte qu'on lit seulement.
          { role: "presentation" },
      handleKeyDown: openToolbarOnShortcut,
    },
    onUpdate: ({ editor: current }) => {
      // Une transaction que l'éditeur lance seul (nœud final ajouté, Markdown renormalisé) ne change rien à ce
      // que la personne voit : le contenu reste celui chargé, donc rien n'est enregistré à l'ouverture.
      const { markdown: before, raw } = loaded.current;
      const next = serializeMarkdown(current, flavour);
      handlers.current.onChange?.(next === before ? raw : next);
    },
    onBlur: () => handlers.current.onBlur?.(),
  });
  const load = useCallback(
    (raw: string) => {
      if (!editor) return;
      loadMarkdown(editor, raw, flavour);
      loaded.current = { markdown: serializeMarkdown(editor, flavour), raw };
    },
    [editor, flavour],
  );
  useEffect(() => load(markdown), [load, markdown]);
  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);
  return { editor, load };
}

interface SurfaceProps {
  editor: Editor;
  editable: boolean;
  /** Action de l'agent sur la sélection ; absent : barre de mise en forme seule. */
  onAgentAction?: ((action: AgentAction, selection: string) => void) | undefined;
  testId?: string;
  className?: string;
  /** Contenu rendu sous le texte (propositions ancrées de l'espace Idée). */
  children?: ReactNode;
}

/** Le texte, et en saisie : barre de la sélection, invite de fin de document et menu « / ». */
export function MarkdownEditorSurface({
  editor,
  editable,
  onAgentAction,
  testId,
  className,
  children,
}: SurfaceProps) {
  return (
    <div className="relative flex flex-col gap-[18px]">
      {editable ? <EditorSelectionBubble editor={editor} onAgentAction={onAgentAction} /> : null}
      <Prose data-testid={testId} className={className}>
        <EditorContent editor={editor} />
      </Prose>
      {children}
      {editable ? (
        <>
          <button
            type="button"
            onClick={() => editor.chain().focus("end").run()}
            className="w-fit rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ProseInvite />
          </button>
          <EditorSlashMenu editor={editor} />
        </>
      ) : null}
    </div>
  );
}
