import { bindMessages } from "@koklo/kit";
import type { AppWindowProps } from "@koklo/shell";
import { Button, EmptyState, useFormat } from "@koklo/ui";
import { useMemo } from "react";
import { IDEA_PAGE_IDS, type IdeaPageId, routeOfPage } from "../../domain/pages.ts";
import { ideaMessages } from "../../messages.ts";

type Messages = ReturnType<typeof bindMessages<typeof ideaMessages>>;

/** The page a window path shows; the need, the first page, when the path is none of the five. */
export function pageOfPath(path: string): IdeaPageId {
  return IDEA_PAGE_IDS.find((id) => routeOfPage(id) === path) ?? IDEA_PAGE_IDS[0];
}

const TITLES = {
  besoin: "idea.page.besoinTitle",
  "pour-qui": "idea.page.pourQuiTitle",
  objectifs: "idea.page.objectifsTitle",
  perimetre: "idea.page.perimetreTitle",
  concurrence: "idea.page.concurrenceTitle",
} as const satisfies Record<IdeaPageId, keyof Messages>;

const HELP = {
  besoin: "idea.help.besoin",
  "pour-qui": "idea.help.pourQui",
  objectifs: "idea.help.objectifs",
  perimetre: "idea.help.perimetre",
  concurrence: "idea.help.concurrence",
} as const satisfies Record<IdeaPageId, keyof Messages>;

/**
 * The window of the Idea: one page per sidebar entry, chosen by the path. A new project has no text yet, so every
 * page shows its help sentence and the Propose with Koklo button. The proposal itself comes with KO-205; the button is only
 * shown here.
 */
export default function IdeaScreen({ path }: AppWindowProps) {
  // The desktop sets the reader's locale for every window.
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(ideaMessages, locale), [locale]);
  const page = pageOfPath(path);
  return (
    <EmptyState
      title={m[TITLES[page]]()}
      description={m[HELP[page]]()}
      actions={
        <Button variant="koklo" icon="auto_awesome">
          {m["idea.page.proposeWithKoklo"]()}
        </Button>
      }
    />
  );
}
