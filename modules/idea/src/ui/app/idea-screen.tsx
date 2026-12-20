import { bindMessages } from "@koklo/kit";
import type { AppWindowProps } from "@koklo/shell";
import { Badge, Button, Icon, useFormat } from "@koklo/ui";
import { type CSSProperties, useMemo } from "react";
import {
  IDEA_PAGE_IDS,
  type IdeaPageId,
  type IdeaPageStatus,
  REQUIRED_PAGE,
  routeOfPage,
} from "../../domain/pages.ts";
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

const HELP_KEYS = {
  besoin: "idea.help.besoin",
  "pour-qui": "idea.help.pourQui",
  objectifs: "idea.help.objectifs",
  perimetre: "idea.help.perimetre",
  concurrence: "idea.help.concurrence",
} as const satisfies Record<IdeaPageId, keyof Messages>;

const STATUSES = {
  empty: "idea.status.empty",
  draft: "idea.status.draft",
  review: "idea.status.review",
  stable: "idea.status.stable",
} as const satisfies Record<IdeaPageStatus, keyof Messages>;

// The window's own layout, from the board's tokens (a module ships no stylesheet: its build is plain TypeScript).
const PAGE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 20,
  maxInlineSize: 720,
  padding: 24,
};
const BANNER: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  marginBlockStart: -8,
  padding: "12px 16px",
  borderRadius: 16,
  background: "var(--ko-chip)",
  fontSize: "var(--ko-text-small)",
  lineHeight: 1.45,
};
const HEAD: CSSProperties = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 };
const TITLE: CSSProperties = {
  margin: 0,
  fontSize: 30,
  fontWeight: "var(--ko-weight-semibold)" as CSSProperties["fontWeight"],
  letterSpacing: "var(--ko-tracking-heading)",
  lineHeight: "var(--ko-leading-tight)",
};
const BODY: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  gap: 16,
};
const HELP: CSSProperties = {
  margin: 0,
  fontSize: 17,
  lineHeight: 1.6,
  color: "var(--ko-muted)",
};

/**
 * The window of the Idea: one page per sidebar entry, chosen by the path. A new project has no text yet, so every
 * page keeps its layout (banner, title and chip, help sentence) and shows the Propose with Koklo button. The proposal
 * itself comes with KO-205; the button is only shown here.
 */
export default function IdeaScreen({ path }: AppWindowProps) {
  // The desktop sets the reader's locale for every window.
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(ideaMessages, locale), [locale]);
  const page = pageOfPath(path);
  // Nothing is read from the spec yet (see the ticket's Built note): every page is empty.
  const status = m[STATUSES.empty]();
  return (
    <div style={PAGE}>
      <div style={BANNER}>
        <Icon name="info" size={20} />
        <span>{m["idea.page.banner"]()}</span>
      </div>
      <header style={HEAD}>
        <h1 style={TITLE}>{m[TITLES[page]]()}</h1>
        <Badge>{page === REQUIRED_PAGE ? m["idea.page.requiredChip"]({ status }) : status}</Badge>
      </header>
      <div style={BODY}>
        <p style={HELP}>{m[HELP_KEYS[page]]()}</p>
        <Button variant="koklo" icon="auto_awesome">
          {m["idea.page.proposeWithKoklo"]()}
        </Button>
      </div>
    </div>
  );
}
