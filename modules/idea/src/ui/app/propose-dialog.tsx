import type { ProposalCard, ProposalOutput } from "@koklo/kit";
import { useModuleHost } from "@koklo/shell";
import { type ProposalRunInput, ProposalDialog as SharedDialog } from "@koklo/ui";
import { isIdeaPageId } from "../../domain/pages.ts";
import type { Messages } from "./labels.ts";

/**
 * The Propose with Koklo action on the idea (board FinIdeeProposition): the platform's shared dialog, wired to the module's
 * operations. Koklo proposes the missing pages (`idea.propose`, which reads the need and applies its limits on the
 * server); keeping a card saves the page under the person's name (`idea.updatePage`, from the card's own call);
 * dismissing one sets the page aside (`idea.dismissPage`) and restoring brings it back (`idea.restorePage`).
 */
export function IdeaProposeDialog({
  open,
  onOpenChange,
  onSaved,
  m,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Something was written: the window reads the pages again. */
  onSaved(): void;
  m: Messages;
}) {
  const host = useModuleHost();
  const projectId = host.projectId ?? "";
  const pageOf = (card: ProposalCard) =>
    card.key && isIdeaPageId(card.key) ? card.key : undefined;
  const setAside =
    (operation: "idea.dismissPage" | "idea.restorePage") => async (card: ProposalCard) => {
      const page = pageOf(card);
      if (!page) return;
      await host.call(operation, { projectId, page });
      onSaved();
    };
  // The module's own errors (the need is empty, a page already has text) are in its catalog; the rest is the platform's.
  const errorText = (error: unknown): string | undefined => {
    const failure = host.errorOf(error);
    const text = failure ? (m as Record<string, unknown>)[failure.key] : undefined;
    return typeof text === "function"
      ? (text as (params: unknown) => string)(failure?.params)
      : host.proposalErrorText(error);
  };
  return (
    <SharedDialog
      open={open}
      onOpenChange={onOpenChange}
      labels={host.proposalLabels}
      errorText={errorText}
      // Four pages at most, whatever the depth: the depth choice and "go further" would change nothing.
      singlePass
      context={m["idea.propose.context"]()}
      run={(input: ProposalRunInput) =>
        host.call<ProposalOutput>("idea.propose", { projectId, ...input })
      }
      accept={async ({ operation, input }) => {
        await host.call(operation, input);
        onSaved();
      }}
      onDismiss={setAside("idea.dismissPage")}
      onRestore={setAside("idea.restorePage")}
    />
  );
}
