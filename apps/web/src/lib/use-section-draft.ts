"use client";

import { useCallback, useState } from "react";
import {
  DRAFT_TTL_MS,
  draftKey,
  readStored,
  removeStored,
  withOwner,
  writeStored,
} from "./feature-draft.ts";
import { useStorageScope } from "./use-storage-scope.ts";

interface SectionDraft {
  markdown: string;
  /** Texte de la section quand la saisie a commencé. */
  base: string;
}

const isSectionDraft = (data: Record<string, unknown>): boolean =>
  typeof data.markdown === "string" && typeof data.base === "string";

/**
 * Brouillon d'une section (TK-115l) : gardé sur l'appareil comme les autres brouillons de la spec (7 jours, effacé à la
 * déconnexion et quand le lot est écrit), pour qu'un changement de section ou d'onglet ne perde rien.
 */
export function useSectionDraft(projectId: string, specId: string) {
  const scope = useStorageScope();
  const key = draftKey(projectId, specId);
  const read = useCallback(
    () => readStored(key, scope, Date.now(), DRAFT_TTL_MS, isSectionDraft) as SectionDraft | null,
    [key, scope],
  );
  const [, setVersion] = useState(0);
  const keep = useCallback(
    (draft: SectionDraft) => {
      if (draft.markdown.trim() === draft.base.trim()) removeStored(key);
      else if (scope) {
        writeStored(key, withOwner(scope, { ...draft, savedAt: new Date().toISOString() }));
      }
    },
    [key, scope],
  );
  const drop = useCallback(() => {
    removeStored(key);
    setVersion((version) => version + 1);
  }, [key]);
  return { read, keep, drop };
}
