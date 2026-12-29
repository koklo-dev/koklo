import { bindMessages } from "@koklo/kit";
import { type AppWindowProps, useModuleHost, useShell, WindowBreadcrumb } from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { besideCurrent } from "../../domain/page.ts";
import { versionsMessages } from "../../messages.ts";
import type { VersionPage, VersionSent } from "../../operations/specs.ts";
import { AllVersions } from "./all-versions.tsx";
import { LaterPage } from "./later.tsx";
import { useVersionsList } from "./list.ts";
import { NewVersionDialog } from "./new-version-dialog.tsx";
import {
  AnswerDialog,
  type Change,
  Contents,
  HandTagNote,
  type Messages,
  NextCard,
  StatePill,
  Steps,
  SubmitDialog,
} from "./parts.tsx";
import { LATER_ROUTE, placeOf, versionRoute } from "./routes.ts";
import { SideVersion, VersionTabs } from "./side-version.tsx";
import { VersionsSidebar } from "./sidebar.tsx";
import { GOAL, H1, PAGE, TITLE } from "./styles.ts";

/** Project info's page of the project's people, where the client is invited (KO-304). */
const INVITE = { app: "project-info", path: "/people" } as const;

/** The window a deliverable of the content opens: the Functional module's, else the framing's own (KO-402). */
const appOf = (deliverable: string): string =>
  deliverable === "functional" ? "functional" : `framing.${deliverable}`;

/**
 * A version's page (the current one when `version` is left out), read again when something changed here or elsewhere;
 * what was read stays meanwhile, until another version is asked for.
 */
function usePage(version: string | undefined) {
  const { projectId, call, onChanged } = useModuleHost();
  const [page, setPage] = useState<VersionPage>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    call<VersionPage>("versions.get", version ? { projectId, version } : { projectId }).then(
      (read) => mine === latest.current && setPage(read),
      () => mine === latest.current && setFailed(true),
    );
  }, [call, projectId, version]);
  useEffect(() => {
    setPage(undefined);
    reload();
  }, [reload]);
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

/** The versions loading, or why they could not be read, with "Réessayer". */
function ListWaiting({ failed, onRetry, m }: { failed: boolean; onRetry(): void; m: Messages }) {
  return failed ? (
    <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span>{m["versions.all.failed"]()}</span>
      <Button onClick={onRetry}>{m["versions.load.retry"]()}</Button>
    </div>
  ) : (
    <SkeletonList label={m["versions.all.loading"]()} />
  );
}

/**
 * The Versions window: the project's versions in its sidebar (KO-601), `Toutes les versions` with "Nouvelle version",
 * "Plus tard" with the elements of no version, and the page of any version (KO-506, KO-602), the one the desktop follows
 * at `/` (KO-603).
 */
export default function VersionsScreen({ path, params, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(versionsMessages, locale), [locale]);
  const host = useModuleHost();
  const place = placeOf(path, params);
  const versions = useVersionsList();
  // "Nouvelle version" of the badge's menu opens `Toutes les versions` with the dialog (KO-603).
  const asksNew = place.page === "all" && new URLSearchParams(path.split("?")[1] ?? "").has("new");
  const [creating, setCreating] = useState(asksNew);
  useEffect(() => {
    if (asksNew) setCreating(true);
  }, [asksNew]);
  const sidebar = (
    <VersionsSidebar list={versions.list} place={place} onNavigate={navigate} m={m} />
  );
  if (place.page === "version") {
    // `/` is the version the desktop follows (KO-603), the current one unless the person picked another.
    return <VersionView number={place.number ?? host.version} sidebar={sidebar} m={m} />;
  }
  const trail = (
    <WindowBreadcrumb
      label={m["versions.trail.label"]()}
      items={[
        place.page === "later"
          ? { id: "later", label: m["versions.trail.later"]() }
          : { id: "all", label: m["versions.trail.all"]() },
      ]}
    />
  );
  const list = versions.list;
  if (!list) {
    return (
      <>
        {trail}
        {sidebar}
        <div style={PAGE}>
          <ListWaiting failed={versions.failed} onRetry={versions.reload} m={m} />
        </div>
      </>
    );
  }
  return (
    <>
      {trail}
      {sidebar}
      {place.page === "later" ? (
        <LaterPage m={m} />
      ) : (
        <AllVersions
          list={list}
          onOpenVersion={(number) => navigate(versionRoute(number))}
          onOpenLater={() => navigate(LATER_ROUTE)}
          {...(list.canManage ? { onCreate: () => setCreating(true) } : {})}
          m={m}
        />
      )}
      {list.canManage ? (
        <NewVersionDialog
          open={creating}
          list={list}
          onOpenChange={setCreating}
          onCreated={(made) => {
            // The sidebar, the desktop and the other windows read again; a host that spreads nothing: this window.
            if (host.changed) host.changed();
            else versions.reload();
            navigate(versionRoute(made.number));
          }}
          m={m}
        />
      ) : null}
    </>
  );
}

/**
 * A version's page. The current one, or a signed one (KO-506): its title and state, its steps, what comes next
 * (submitting it to the client, then where she stands) and its content. Any other version moves beside the current one
 * (KO-602): its elements, and following it on the desktop. Both get the Content and Changes tabs once a lower version
 * can be compared with.
 */
function VersionView({
  number: asked,
  sidebar,
  m,
}: {
  number: string | undefined;
  sidebar: ReactNode;
  m: Messages;
}) {
  const { openApp } = useShell();
  const { page, failed, reload } = usePage(asked);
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
        {sidebar}
        <div style={PAGE}>{failure ?? <SkeletonList label={m["versions.load.loading"]()} />}</div>
      </>
    );
  }
  const facts = page.versions.find((line) => line.number === number);
  if (facts && besideCurrent(facts)) {
    return (
      <>
        {trail}
        {sidebar}
        <div style={PAGE}>
          {failure}
          <SideVersion page={page} m={m} />
        </div>
      </>
    );
  }
  return (
    <>
      {trail}
      {sidebar}
      <div style={PAGE}>
        {failure}
        <div>
          <div style={TITLE}>
            <h1 style={H1}>{m["versions.page.title"]({ version: number })}</h1>
            <StatePill m={m} state={page.version.state} />
          </div>
          {page.version.goal ? <p style={GOAL}>{page.version.goal}</p> : null}
        </div>
        <VersionTabs page={page} m={m}>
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
          <HandTagNote page={page} m={m} />
          <Contents page={page} onOpen={(deliverable) => openApp(appOf(deliverable))} m={m} />
        </VersionTabs>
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
