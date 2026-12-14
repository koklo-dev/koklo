import type { WidgetProps } from "@koklo/shell";
import { Button, EmptyState } from "@koklo/ui";

/** The desktop widget. Until the module has data to show, it shows its empty state, translated by the desktop. */
export default function ModuleTemplateWidget({ emptyState, openEmptyStateAction }: WidgetProps) {
  return (
    <EmptyState
      title={emptyState.message}
      actions={
        emptyState.actionLabel ? (
          <Button onClick={openEmptyStateAction}>{emptyState.actionLabel}</Button>
        ) : undefined
      }
    />
  );
}
