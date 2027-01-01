import "@koklo/ui/styles.css";
import "./ui-page.css";
import { useState } from "react";
import { useDemoContent } from "./demo-content.ts";
import { BadgesSection, ButtonsSection, SearchSection, TableSection } from "./ui-gallery.tsx";
import { DeliverableSection } from "./ui-gallery-deliverable.tsx";
import {
  AppsSection,
  DialogSection,
  MenuSection,
  ProposalSection,
  StatesSection,
  TabsSection,
} from "./ui-gallery-more.tsx";

type Theme = "light" | "dark";

function ThemeColumn({ theme }: { theme: Theme }) {
  const { text } = useDemoContent();
  // Dialogs and menus mount inside the column so they take its theme.
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const name = theme === "light" ? text.light : text.dark;
  return (
    <section ref={setContainer} data-theme={theme} className="ko-surface dev-ui__column">
      <h2 className="dev-ui__column-title">{name}</h2>
      <ButtonsSection />
      <BadgesSection />
      <TableSection scope={name} />
      <SearchSection scope={name} />
      <StatesSection />
      <ProposalSection />
      <DialogSection container={container} />
      <TabsSection />
      <DeliverableSection scope={name} />
      <MenuSection container={container} />
      <AppsSection />
    </section>
  );
}

/** /dev/ui, development only: every @koklo/ui component, in light and dark mode side by side. */
export function UiPage() {
  const { text } = useDemoContent();
  return (
    <main className="dev-ui" data-theme="light">
      <header className="dev-ui__header">
        <h1>{text.title}</h1>
        <p>{text.lead}</p>
      </header>
      <div className="dev-ui__columns">
        <ThemeColumn theme="light" />
        <ThemeColumn theme="dark" />
      </div>
    </main>
  );
}
