"use client";

import type { IdeaPage } from "@koklo/contract";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { AgentAction } from "../lib/idea-agent-labels.ts";
import {
  type ProposalSlot,
  proposalSlotsExtension,
  setProposalSlots,
} from "../lib/idea-proposal-slots.ts";
import type { Replacement } from "../lib/use-idea-autosave.ts";
import { MarkdownEditorSurface, useMarkdownEditor } from "./markdown-editor.tsx";

interface Props {
  page: IdeaPage;
  editable: boolean;
  replacement: Replacement | null;
  onChange: (contentMd: string) => void;
  onBlur: () => void;
  /** Propositions de l'agent à poser sous leur bloc d'ancre, rendues par `renderSlot` (TK-90). */
  slots?: ProposalSlot[];
  renderSlot?: (id: string) => ReactNode;
  /** Action de l'agent sur la sélection (Développer, Challenger...) ; absent = barre de mise en forme seule. */
  onAgentAction?: (action: AgentAction, selection: string) => void;
}

const NO_SLOTS: ProposalSlot[] = [];

/** Hôtes DOM des emplacements : ProseMirror les crée, React y rend par portail. */
function useSlotHosts() {
  const [hosts, setHosts] = useState<Record<string, HTMLElement>>({});
  const mount = useCallback(
    (id: string, element: HTMLElement) => setHosts((previous) => ({ ...previous, [id]: element })),
    [],
  );
  const unmount = useCallback(
    (id: string, element: HTMLElement) =>
      setHosts((previous) => {
        if (previous[id] !== element) return previous;
        const { [id]: _removed, ...rest } = previous;
        return rest;
      }),
    [],
  );
  return { hosts, host: { mount, unmount } };
}

/**
 * Éditeur d'une page de l'espace Idée : l'éditeur partagé (`useMarkdownEditor`), les emplacements des propositions de
 * l'agent et le remplacement du contenu après un conflit. En lecture seule, le même rendu sans saisie.
 */
export function IdeaEditor({
  page,
  editable,
  replacement,
  onChange,
  onBlur,
  slots = NO_SLOTS,
  renderSlot,
  onAgentAction,
}: Props) {
  const { hosts, host } = useSlotHosts();
  const { editor, load } = useMarkdownEditor({
    flavour: "idea",
    markdown: page.contentMd,
    editable,
    label: `Contenu de la page ${page.title}`,
    extensions: [proposalSlotsExtension(host)],
    onChange,
    onBlur,
  });
  useEffect(() => {
    if (replacement) load(replacement.contentMd);
  }, [load, replacement]);
  useEffect(() => {
    if (editor) setProposalSlots(editor, slots);
  }, [editor, slots]);
  if (!editor) return null;
  return (
    <MarkdownEditorSurface
      editor={editor}
      editable={editable}
      onAgentAction={onAgentAction}
      testId="idea-editor"
    >
      {renderSlot
        ? slots.map((slot) => {
            const element = hosts[slot.id];
            return element ? createPortal(renderSlot(slot.id), element, slot.id) : null;
          })
        : null}
    </MarkdownEditorSurface>
  );
}
