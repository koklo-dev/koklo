import type { ProposalDialogLabels } from "@koklo/ui";
import { useCallback, useMemo } from "react";
import { errorMessageOf, useMessages, useTranslate } from "./i18n.tsx";

/**
 * The texts of the shared "Propose with Koklo" dialog (KO-208), in the person's language. A module's window gives them
 * to `ProposalDialog` as they are: the words of the dialog are the platform's, not the module's.
 */
export function useProposalLabels(): ProposalDialogLabels {
  const m = useMessages();
  return useMemo(
    () => ({
      title: m["web.propose.title"](),
      subtitle: m["web.propose.subtitle"](),
      close: m["web.propose.close"](),
      depth: m["web.propose.depth"](),
      essential: m["web.propose.essential"](),
      complete: m["web.propose.complete"](),
      request: m["web.propose.request"](),
      requestHint: m["web.propose.requestHint"](),
      sources: m["web.propose.sources"](),
      run: m["web.propose.run"](),
      running: m["web.propose.running"](),
      goFurther: m["web.propose.goFurther"](),
      kind: m["web.propose.kind"](),
      note: m["web.propose.note"](),
      dismiss: m["web.propose.dismiss"](),
      edit: m["web.propose.edit"](),
      accept: m["web.propose.accept"](),
      why: m["web.propose.why"](),
      acceptAll: (count: number) => m["web.propose.acceptAll"]({ count }),
      editTitle: m["web.propose.editTitle"](),
      editBody: m["web.propose.editBody"](),
      accepted: m["web.propose.accepted"](),
      dismissedHeading: m["web.propose.dismissedHeading"](),
      restore: m["web.propose.restore"](),
      questions: m["web.propose.questions"](),
      leftOut: m["web.propose.leftOut"](),
      overLimit: m["web.propose.overLimit"](),
      runFailed: m["web.propose.runFailed"](),
      acceptFailed: m["web.propose.acceptFailed"](),
      proposals: m["web.propose.proposals"](),
      cancelEdit: m["web.propose.cancelEdit"](),
      nothing: m["web.propose.nothing"](),
    }),
    [m],
  );
}

/**
 * What the server said when a proposal call failed, in the person's language: its Kit error's message key translated
 * (a budget reached, no AI set up, a refused permission, KO-208). Undefined for a failure with no key (the network): the
 * dialog then says its own text. Pass it to `ProposalDialog` as `errorText`.
 */
export function useProposalErrorText(): (error: unknown) => string | undefined {
  const t = useTranslate();
  // Stable while the language holds: a window's host is memoised on it.
  return useCallback(
    (error: unknown) => {
      const message = errorMessageOf(error);
      return message ? t(message) : undefined;
    },
    [t],
  );
}
