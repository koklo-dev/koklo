import { bindMessages } from "@koklo/kit";
import {
  type AppWindowProps,
  useModuleHost,
  useShell,
  WindowBreadcrumb,
  WindowSidebarSection,
} from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { versionsMessages } from "../../messages.ts";
import type { VersionPage, VersionSent } from "../../operations/specs.ts";
import {
  AnswerDialog,
  type Change,
  Contents,
  type Messages,
  NextCard,
  StatePill,
  Steps,
  SubmitDialog,
  stateWord,
} from "./parts.tsx";
import { GOAL, H1, PAGE, TITLE } from "./styles.ts";

/** Project info's page of the project's people, where the client is invited (KO-304). */
const INVITE = { app: "project-info", path: "/people" } as const;

/** The window a deliverable of the content opens: the Functional module's, else the framing's own (KO-402). */
const appOf = (deliverable: string): string =>
  deliverable === "functional" ? "functional" : `framing.${deliverable}`;

/** The version page, read again when something changed here or elsewhere; what was read stays meanwhile. */
function usePage() {
  const { projectId, call, onChanged } = useModuleHost();
  const [page, setPage] = useState<VersionPage>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    call<VersionPage>("versions.get", { projectId }).then(
      (read) => mine === latest.current && setPage(read),
      () => mine === latest.current && setFailed(true),
    );
  }, [call, projectId]);
  useEffect(() => reload(), [reload]);
  // A deliverable frozen, a proposal reviewed, the version submitted: here or in another window.
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { page, failed, reload };
}

type Said = { readonly text: string; readonly refused: boolean } | null;

/**
 * Submitting and reminding, with what each said. After either, this window and the desktop read again (a host that
 * spreads nothing: this window only). A refused or failed submission rejects with the reason, for the dialog to show.
 */
function useActions(
  number: string,
  client: string,
  reload: () => void,
  m: ReturnType<typeof bindMessages<typeof versionsMessages>>,
) {
  const host = useModuleHost();
  const [submitting, setSubmitting] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const done = () => (host.changed ? host.changed() : reload());
  const errorText = (error: unknown, fallback: string) => host.proposalErrorText(error) ?? fallback;
  const submit = (note: string) =>
    host
      .call<VersionSent>("versions.submit", { projectId: host.projectId, version: number, note })
      .then(
        (sent) => {
          setSubmitting(false);
          setSaid({
            text: m["versions.submit.done"]({ version: sent.version, client }),
            refused: false,
          });
          done();
        },
        (error: unknown) => {
          // The page reads again what may have changed meanwhile (a deliverable reopened, the client gone).
          reload();
          throw new Error(errorText(error, m["versions.submit.failed"]()));
        },
      );
  const remind = () => {
    setReminding(true);
    setSaid(null);
    host
      .call<VersionSent>("versions.remind", { projectId: host.projectId, version: number })
      .then(
        () => {
          setSaid({ text: m["versions.client.reminded"]({ client }), refused: false });
          done();
        },
        (error: unknown) =>
          setSaid({ text: errorText(error, m["versions.client.remindFailed"]()), refused: true }),
      )
      .finally(() => setReminding(false));
  };
  const open = () => {
    setSaid(null);
    setSubmitting(true);
  };
  /** The answer to one of her change requests, with the module's operation the page gave (KO-508). */
  const answer = (change: Change, text: string) => {
    if (!change.answerWith) return Promise.reject(new Error(m["versions.answer.failed"]()));
    return host.call(change.answerWith, { projectId: host.projectId, id: change.id, text }).then(
      () => {
        setSaid({ text: m["versions.answer.done"]({ client }), refused: false });
        done();
      },
      (error: unknown) => {
        reload();
        throw new Error(errorText(error, m["versions.answer.failed"]()));
      },
    );
  };
  return { submitting, setSubmitting, reminding, said, submit, remind, open, answer, setSaid };
}

/** The window's sidebar: the project's versions with their state; only the current one opens, for now. */
function VersionList({ page, m }: { page: VersionPage | undefined; m: Messages }) {
  const number = page?.version.number;
  return (
    <WindowSidebarSection
      label={m["versions.sidebar.versions"]()}
      entries={(page?.versions ?? []).map((version) => ({
        id: version.number,
        label: m["versions.trail.version"]({ version: version.number }),
        count: stateWord(m, version.state),
        current: version.number === number,
        // The other versions have their page in sprint 6.
        disabled: version.number !== number,
        onSelect: () => undefined,
      }))}
    />
  );
}

/**
 * The Versions window (KO-506): the project's versions in its sidebar, and the page of the current one, its steps, what
 * comes next (submitting it to the client, then where she stands) and its content. The other versions have their page
 * in sprint 6.
 */
export default function VersionsScreen(_: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(versionsMessages, locale), [locale]);
  const { openApp } = useShell();
  const { page, failed, reload } = usePage();
  const number = page?.version.number ?? "";
  const client = page?.client?.firstName ?? m["versions.client.fallbackName"]();
  const act = useActions(number, client, reload, m);
  const [answering, setAnswering] = useState<Change | null>(null);
  const trail = (
    <WindowBreadcrumb
      label={m["versions.trail.label"]()}
      items={
        number ? [{ id: "version", label: m["versions.trail.version"]({ version: number }) }] : []
      }
    />
  );
  const failure = failed ? (
    <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span>{m["versions.load.failed"]()}</span>
      <Button onClick={reload}>{m["versions.load.retry"]()}</Button>
    </div>
  ) : null;
  if (!page) {
    return (
      <>
        {trail}
        <VersionList page={page} m={m} />
        <div style={PAGE}>{failure ?? <SkeletonList label={m["versions.load.loading"]()} />}</div>
      </>
    );
  }
  return (
    <>
      {trail}
      <VersionList page={page} m={m} />
      <div style={PAGE}>
        {failure}
        <div>
          <div style={TITLE}>
            <h1 style={H1}>{m["versions.page.title"]({ version: number })}</h1>
            <StatePill m={m} state={page.version.state} />
          </div>
          {page.version.goal ? <p style={GOAL}>{page.version.goal}</p> : null}
        </div>
        <Steps page={page} client={client} m={m} />
        <NextCard
          page={page}
          client={client}
          reminding={act.reminding}
          said={act.said}
          actions={{
            onSubmit: act.open,
            onInvite: () => openApp(INVITE.app, INVITE.path),
            onOpen: (app) => openApp(app),
            onRemind: act.remind,
            onAnswer: (change) => {
              act.setSaid(null);
              setAnswering(change);
            },
          }}
          m={m}
        />
        <Contents page={page} onOpen={(deliverable) => openApp(appOf(deliverable))} m={m} />
      </div>
      <AnswerDialog
        change={answering}
        client={client}
        onClose={() => setAnswering(null)}
        onConfirm={act.answer}
        m={m}
      />
      {page.client && page.blockers.length === 0 ? (
        <SubmitDialog
          open={act.submitting}
          page={page}
          onOpenChange={act.setSubmitting}
          onConfirm={act.submit}
          m={m}
        />
      ) : null}
    </>
  );
}
