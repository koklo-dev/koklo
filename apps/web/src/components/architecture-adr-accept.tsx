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
import { useState } from "react";
import {
  ADR_ACCEPT_ERROR,
  ADR_ACCEPT_MAX,
  acceptButtonText,
  acceptDescription,
  acceptTitle,
} from "../lib/adr-accept.ts";
import { useAdrAccept } from "../lib/use-adr-accept.ts";
import type { ArchitecturePageModel } from "../lib/use-architecture-page.ts";
import { VALIDATED_WARNING } from "./domain-form-sheet.tsx";

/** « Accepter les N décisions proposées » (TK-115h) : une confirmation, puis un seul commit. */
export function ArchitectureAdrAccept({ page }: { page: ArchitecturePageModel }) {
  const { total, blocked, failed, accept } = useAdrAccept(page);
  const [open, setOpen] = useState(false);
  if (total === 0) return null;
  const sent = Math.min(total, ADR_ACCEPT_MAX);
  return (
    <div className="flex flex-col items-start gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        icon="done_all"
        className="max-md:h-11"
        disabled={blocked !== null}
        onClick={() => setOpen(true)}
      >
        {acceptButtonText(total)}
      </Button>
      {blocked ? <p className="text-caption text-muted-foreground">{blocked}</p> : null}
      {failed ? (
        <InlineAlert variant="error" icon="error" role="alert">
          {ADR_ACCEPT_ERROR}
        </InlineAlert>
      ) : null}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{acceptTitle(sent)}</AlertDialogTitle>
            <AlertDialogDescription>
              {acceptDescription(total)}
              {page.header.status === "validated" ? ` ${VALIDATED_WARNING}` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => void accept()}>Accepter</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
