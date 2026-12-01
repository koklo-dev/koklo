"use client";

import { InlineAlert } from "@koklo/ui";
import { useEffect, useRef, useState } from "react";
import { SECTION_SAVE, SECTION_SAVING, SECTION_STALE } from "../lib/section-edit.ts";
import { useSectionDraft } from "../lib/use-section-draft.ts";
import { useSectionSave } from "../lib/use-section-save.ts";
import type { DocumentSection, DocumentWriting } from "./spec-document-tab.tsx";
import { SectionEditor } from "./spec-section-editor.tsx";

interface Props {
  writing: DocumentWriting;
  section: DocumentSection;
  commitSha: string | undefined;
  /** Relit le document une fois le texte écrit. */
  onSaved: () => unknown;
  onClose: () => void;
}

/** Une fois le texte écrit : le brouillon est effacé, le document relu, la saisie fermée (une seule fois). */
function useAfterSave(saved: boolean, then: () => void): void {
  const done = useRef(false);
  useEffect(() => {
    if (!saved || done.current) return;
    done.current = true;
    then();
  }, [saved, then]);
}

/** Modification d'une section enregistrée : brouillon sur l'appareil, puis un lot d'une opération (un commit). */
export function SectionWriting({ writing, section, commitSha, onSaved, onClose }: Props) {
  const draft = useSectionDraft(writing.projectId, section.specId);
  const [kept] = useState(() => draft.read());
  const [base] = useState(() => kept?.base ?? section.markdown);
  const { save, blocked, saved, saving } = useSectionSave(writing, {
    specId: section.specId,
    title: section.title,
    commitSha,
  });
  useAfterSave(saved, () => {
    draft.drop();
    void onSaved();
    onClose();
  });
  const stale = base !== section.markdown && !saving;
  return (
    <SectionEditor
      title={section.title}
      start={kept?.markdown ?? section.markdown}
      base={section.markdown}
      onChange={(markdown) => draft.keep({ markdown, base })}
      saveLabel={saving ? SECTION_SAVING : SECTION_SAVE}
      saving={saving}
      blocked={blocked}
      notice={
        stale ? (
          <InlineAlert variant="warning" icon="info" role="note">
            {SECTION_STALE}
          </InlineAlert>
        ) : null
      }
      onSave={save}
      onCancel={() => {
        draft.drop();
        onClose();
      }}
    />
  );
}
