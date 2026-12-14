import { bindMessages } from "@koklo/kit";
import type { AppWindowProps } from "@koklo/shell";
import { EmptyState, useFormat } from "@koklo/ui";
import { useMemo } from "react";
import { moduleTemplateMessages } from "../../messages.ts";

/**
 * The window of the app: one screen per sidebar entry, chosen by the path. Every text comes from the catalogs, and
 * data comes only from the module's operations.
 */
export default function ModuleTemplateScreen({ path }: AppWindowProps) {
  // The desktop sets the reader's locale for every window.
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(moduleTemplateMessages, locale), [locale]);
  if (path === "/about") {
    return (
      <section>
        <h2>{m["moduleTemplate.about.title"]()}</h2>
        <p>{m["moduleTemplate.about.body"]()}</p>
      </section>
    );
  }
  return (
    <EmptyState
      title={m["moduleTemplate.home.emptyTitle"]()}
      description={m["moduleTemplate.home.emptyDescription"]()}
    />
  );
}
