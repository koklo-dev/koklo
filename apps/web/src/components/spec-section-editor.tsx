"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  InlineAlert,
} from "@koklo/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  SECTION_CANCEL,
  SECTION_DISCARD,
  SECTION_DISCARD_TEXT,
  SECTION_DISCARD_TITLE,
  SECTION_KEEP,
  SECTION_MAX,
  sectionEditorLabel,
  sectionIssueOf,
} from "../lib/section-edit.ts";
import { MarkdownEditorSurface, useMarkdownEditor } from "./markdown-editor.tsx";

/** Les titres du texte restent sous celui de la section, comme en lecture. */
const SECTION_HEADINGS =
  "[&_h1]:text-[length:var(--text-prose-heading-size)] [&_h2]:text-[length:var(--text-prose-heading-size)]";

interface Props {
  title: string;
  /** Texte à l'ouverture : l'éditeur ne le relit plus ensuite, la saisie n'est jamais écrasée. */
  start: string;
  /** Texte qui sert de référence : identique, il n'y a rien à enregistrer. */
  base: string;
  onChange?: (markdown: string) => void;
  saveLabel: string;
  cancelLabel?: string;
  saving?: boolean;
  /** Raison extérieure qui suspend l'envoi (un autre enregistrement en cours). */
  blocked?: string | null;
  notice?: ReactNode;
  onSave: (markdown: string) => void;
  onCancel: () => void;
}

/**
 * Saisie du texte d'une section avec l'éditeur partagé (TK-115l) : la même pour une section enregistrée et pour une
 * rédaction proposée par l'agent. « Annuler » demande confirmation quand le texte a changé.
 */
export function SectionEditor(props: Props) {
  const { title, start, base, saveLabel, cancelLabel = SECTION_CANCEL, saving, blocked } = props;
  const [initial] = useState(start);
  const [value, setValue] = useState(start);
  const [asking, setAsking] = useState(false);
  const { editor } = useMarkdownEditor({
    flavour: "spec",
    markdown: initial,
    editable: true,
    label: sectionEditorLabel(title),
    onChange: (markdown) => {
      setValue(markdown);
      props.onChange?.(markdown);
    },
  });
  const focused = useRef(false);
  useEffect(() => {
    if (!editor || focused.current) return;
    focused.current = true;
    // `commands.focus` attend l'image suivante : la zone n'est pas encore dans la page au premier rendu.
    editor.commands.focus("start");
  }, [editor]);
  if (!editor) return null;
  const changed = value.trim() !== base.trim();
  const issue = sectionIssueOf(value);
  return (
    <div className="flex flex-col gap-3">
      {props.notice}
      <div className="rounded-lg border border-border-strong px-3 py-3 focus-within:ring-2 focus-within:ring-ring">
        <MarkdownEditorSurface editor={editor} editable className={SECTION_HEADINGS} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="max-md:h-11"
          disabled={!changed || issue !== null || saving || Boolean(blocked)}
          onClick={() => props.onSave(value.trim())}
        >
          {saveLabel}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-md:h-11"
          disabled={saving}
          onClick={() => (changed ? setAsking(true) : props.onCancel())}
        >
          {cancelLabel}
        </Button>
        <span className="text-caption text-muted-foreground">
          {value.trim().length} / {SECTION_MAX}
        </span>
      </div>
      {issue && changed ? (
        <InlineAlert variant="warning" icon="info" role="alert">
          {issue}
        </InlineAlert>
      ) : null}
      {blocked ? <p className="text-caption text-muted-foreground">{blocked}</p> : null}
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{SECTION_DISCARD_TITLE}</AlertDialogTitle>
            <AlertDialogDescription>{SECTION_DISCARD_TEXT}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{SECTION_KEEP}</AlertDialogCancel>
            <AlertDialogAction onClick={props.onCancel}>{SECTION_DISCARD}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
