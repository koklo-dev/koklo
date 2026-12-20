import type { ProposalDialogLabels } from "@koklo/ui";
import { useMemo } from "react";
import { useMessages } from "./i18n.tsx";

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
      failed: m["web.propose.failed"](),
      nothing: m["web.propose.nothing"](),
    }),
    [m],
  );
}
