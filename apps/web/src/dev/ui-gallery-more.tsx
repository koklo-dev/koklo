import {
  AppTile,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Menu,
  ProposalCard,
  Segmented,
  SkeletonList,
  Tabs,
} from "@koklo/ui";
import { useState } from "react";
import { useDemoContent } from "./demo-content.ts";
import { Section } from "./ui-section.tsx";

export function StatesSection() {
  const { text } = useDemoContent();
  return (
    <>
      <Section title={text.sections.empty}>
        <EmptyState
          visual={<AppTile color="orange" icon="confirmation_number" />}
          title={text.empty.title}
          description={text.empty.description}
          actions={
            <>
              <Button size="sm" variant="koklo" icon="auto_awesome">
                {text.empty.generate}
              </Button>
              <Button size="sm">{text.empty.manual}</Button>
            </>
          }
        />
      </Section>
      <Section title={text.sections.error}>
        <ErrorState
          icon="cloud_off"
          title={text.error.title}
          description={text.error.description}
          action={<Button size="sm">{text.error.retry}</Button>}
        />
      </Section>
      <Section title={text.sections.loading}>
        <SkeletonList label={text.loading} />
      </Section>
    </>
  );
}

export function ProposalSection() {
  const { text } = useDemoContent();
  const [done, setDone] = useState<string | null>(null);
  return (
    <Section title={text.sections.proposal}>
      <ProposalCard
        context={text.proposal.context}
        kind={text.proposal.kind}
        reason={text.proposal.reason}
        note={done ?? text.proposal.note}
        labels={text.proposal.labels}
        onDismiss={() => setDone(text.proposal.labels.dismiss)}
        onEdit={() => setDone(text.proposal.labels.edit)}
        onAccept={() => setDone(text.proposal.labels.accept)}
      >
        {text.proposal.body}
      </ProposalCard>
    </Section>
  );
}

export function DialogSection({ container }: { container: HTMLElement | null }) {
  const { text } = useDemoContent();
  const [open, setOpen] = useState(false);
  return (
    <Section title={text.sections.dialog}>
      <div className="dev-ui__row">
        <Button variant="primary" onClick={() => setOpen(true)}>
          {text.dialog.open}
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={text.dialog.title}
        description={text.dialog.description}
        confirmLabel={text.dialog.confirm}
        cancelLabel={text.dialog.cancel}
        onConfirm={() => {}}
        container={container}
      />
    </Section>
  );
}

export function TabsSection() {
  const { text } = useDemoContent();
  const [compare, setCompare] = useState("side");
  return (
    <Section title={text.sections.tabs}>
      <Tabs
        label={text.tabs.view}
        appearance="segmented"
        items={[
          {
            value: "sheet",
            label: text.tabs.sheet,
            content: <p className="dev-ui__note">{text.tabs.sheetBody}</p>,
          },
          {
            value: "yaml",
            label: text.tabs.yaml,
            content: <pre className="dev-ui__code">{text.tabs.yamlBody}</pre>,
          },
        ]}
      />
      <Segmented
        label={text.tabs.compare}
        value={compare}
        onValueChange={setCompare}
        options={[
          { value: "side", label: text.tabs.sideBySide },
          { value: "overlay", label: text.tabs.overlay },
        ]}
      />
      <Tabs
        label={text.tabs.ticket}
        items={[
          { value: "build", label: text.tabs.build, content: null },
          { value: "session", label: text.tabs.session, content: null },
          { value: "pull-request", label: text.tabs.pullRequest, content: null },
          { value: "history", label: text.tabs.history, content: null },
        ]}
      />
    </Section>
  );
}

export function MenuSection({ container }: { container: HTMLElement | null }) {
  const { text } = useDemoContent();
  const [env, setEnv] = useState("staging");
  const entries = [
    { id: "staging", label: text.menu.staging, icon: "cloud_done" },
    { id: "production", label: text.menu.production, icon: "public" },
  ].map((entry) => ({ ...entry, selected: env === entry.id, onSelect: () => setEnv(entry.id) }));
  const current = entries.find((entry) => entry.selected)?.label ?? "";
  return (
    <Section title={text.sections.menu}>
      <div className="dev-ui__row">
        <Menu
          container={container}
          trigger={
            <Button trailingIcon="expand_more" aria-label={text.menu.environment(current)}>
              {current}
            </Button>
          }
          entries={[
            ...entries,
            { kind: "separator", id: "separator" },
            {
              id: "local",
              label: text.menu.local,
              icon: "dns",
              hint: text.menu.untracked,
              onSelect: () => {},
            },
          ]}
        />
      </div>
    </Section>
  );
}

export function AppsSection() {
  const { text, apps } = useDemoContent();
  return (
    <Section title={text.sections.apps}>
      <ul className="dev-ui__apps">
        {apps.map((app) => (
          <li key={app.name} className="dev-ui__app">
            <AppTile color={app.color} icon={app.icon} />
            <span>{app.name}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
