import { bindMessages } from "@koklo/kit";
import { type AppWindowProps, useModuleHost } from "@koklo/shell";
import { Button, useFormat } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type IdeaPageState, REQUIRED_PAGE } from "../../domain/pages.ts";
import { ideaMessages } from "../../messages.ts";
import { commentErrorText } from "../comments/error-text.ts";
import { CommentedChip, TeamComments } from "../comments/team-comments.tsx";
import { useComments } from "../comments/use-comments.ts";
import { pageOfPath } from "./labels.ts";
import { PageEditor } from "./page-editor.tsx";
import { IdeaProposeDialog } from "./propose-dialog.tsx";
import { PublishBanner, type Published } from "./publish-banner.tsx";

// The window's own layout, from the board's tokens (a module ships no stylesheet: its build is plain TypeScript).
const PAGE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 20,
  maxInlineSize: 800,
  padding: "24px 40px",
};
const MUTED: CSSProperties = { margin: 0, color: "var(--ko-muted)" };

type Load =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | {
      readonly phase: "ready";
      readonly pages: readonly IdeaPageState[];
      /** What the server says the person may do: the screen follows it, not the host's own guess. */
      readonly canWrite: boolean;
      /** Whether the person may publish: the button is shown only then. */
      readonly canPublish: boolean;
      /** The frozen version of the idea; null while it is a draft. */
      readonly published: Published | null;
    };

/**
 * The idea's pages from `idea.get`, read again by "Try again" and each time another page is shown, so a page is never
 * opened on what it held before it was last saved.
 */
function useIdea(page: string): { load: Load; reload(): void; refresh(): void } {
  const host = useModuleHost();
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [refreshes, setRefreshes] = useState(0);
  const read = useCallback(
    () =>
      host.call<{
        pages: IdeaPageState[];
        canWrite: boolean;
        canPublish: boolean;
        published: Published | null;
      }>("idea.get", { projectId: host.projectId }),
    [host],
  );
  // `attempt` and `page` only re-run the read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the dependencies are the retry counter and the page shown
  useEffect(() => {
    if (!host.projectId) return;
    let live = true;
    setLoad({ phase: "loading" });
    read().then(
      ({ pages, canWrite, canPublish, published }) =>
        live && setLoad({ phase: "ready", pages, canWrite, canPublish, published }),
      () => live && setLoad({ phase: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [host, read, attempt, page]);
  // Reads again without blanking the window: after a publication (the banner keeps the focus), and when the client
  // side comes back to the window, where the team may have published meanwhile.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `refreshes` only re-runs the read
  useEffect(() => {
    if (refreshes === 0 || !host.projectId) return;
    let live = true;
    read().then(
      ({ pages, canWrite, canPublish, published }) =>
        live && setLoad({ phase: "ready", pages, canWrite, canPublish, published }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [host, read, refreshes]);
  const waiting = load.phase === "ready" && !load.canWrite && load.published === null;
  useEffect(() => {
    if (!waiting) return;
    const back = () => {
      if (document.visibilityState === "visible") setRefreshes((count) => count + 1);
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [waiting]);
  return {
    load,
    reload: () => setAttempt((count) => count + 1),
    refresh: () => setRefreshes((count) => count + 1),
  };
}

/**
 * The window of the Idea: one page per sidebar entry, chosen by the path. The page's text is edited in place and saved
 * as it is typed (`idea.updatePage`); the team can set an optional page aside and bring it back. Every text comes from
 * the catalog; the Propose with Koklo button opens the shared proposal dialog (KO-205).
 */
export default function IdeaScreen({ path }: AppWindowProps) {
  // The desktop sets the reader's locale for every window.
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(ideaMessages, locale), [locale]);
  const host = useModuleHost();
  const id = pageOfPath(path);
  const { load, reload, refresh } = useIdea(id);
  const ready = load.phase === "ready" ? load : undefined;
  const stored = ready?.pages.find((page) => page.id === id);
  // The client's comments on the page, for the team that can answer them (board FinIdeeCommentaire).
  const comments = useComments(ready?.canWrite === true);
  const pageComments =
    comments.state.phase === "ready"
      ? comments.state.comments.filter((comment) => comment.page === id)
      : [];
  const commentError = useMemo(() => commentErrorText(host, m), [host, m]);
  // The need as it is being typed: the publish button follows it, not only what was saved.
  const [typedNeed, setTypedNeed] = useState<string | null>(null);
  const saveCurrent = useRef<(() => Promise<boolean>) | null>(null);
  const [proposing, setProposing] = useState(false);
  const focusText = useRef<(() => void) | null>(null);
  // The dialog wrote something: the button that opened it may be gone with the page's new text.
  const wrote = useRef(false);
  // The dialog is closed (its focus trap released): focus goes to the page's text, which stays whatever was kept.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `stored?.version` re-runs it once the page is read again
  useEffect(() => {
    if (proposing || !wrote.current) return;
    wrote.current = false;
    focusText.current?.();
  }, [proposing, stored?.version]);
  const savedNeed = ready?.pages.find((page) => page.id === REQUIRED_PAGE)?.contentMd ?? "";
  const needFilled = (typedNeed ?? savedNeed).trim() !== "";
  const link = {
    onText: id === REQUIRED_PAGE ? setTypedNeed : () => undefined,
    flush: saveCurrent,
    focusText,
  };
  return (
    <div style={PAGE}>
      {ready ? (
        <PublishBanner
          m={m}
          canWrite={ready.canWrite}
          canPublish={ready.canPublish}
          keyOf={(error) => host.errorOf(error)?.key}
          published={ready.published}
          needFilled={needFilled}
          saveFirst={() => saveCurrent.current?.() ?? Promise.resolve(true)}
          publish={() =>
            host.call("idea.publish", { projectId: host.projectId }).then(() => undefined)
          }
          onDone={refresh}
        />
      ) : null}
      {load.phase === "loading" ? (
        <p role="status" style={MUTED}>
          {m["idea.page.loading"]()}
        </p>
      ) : null}
      {load.phase === "failed" ? (
        <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span>{m["idea.page.loadFailed"]()}</span>
          <Button size="sm" onClick={reload}>
            {m["idea.page.retry"]()}
          </Button>
        </div>
      ) : null}
      {stored ? (
        <PageEditor
          // The page's version is in the key: a page Koklo's proposal filled is read again, not kept as it was.
          key={`${host.projectId}/${id}/${stored.version}`}
          page={stored}
          canWrite={ready?.canWrite === true}
          m={m}
          link={link}
          chips={<CommentedChip comments={pageComments} m={m} />}
          propose={() => {
            // Koklo reads what is stored: save the need as typed, then ask.
            void (saveCurrent.current?.() ?? Promise.resolve(true)).then(
              (saved) => saved && setProposing(true),
            );
          }}
        />
      ) : null}
      {ready?.canWrite && pageComments.length > 0 ? (
        <TeamComments
          comments={pageComments}
          m={m}
          errorOf={commentError}
          onAnswered={comments.refresh}
        />
      ) : null}
      {ready?.canWrite && comments.state.phase === "failed" ? (
        <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span>{m["idea.comments.loadFailed"]()}</span>
          <Button size="sm" onClick={comments.reload}>
            {m["idea.page.retry"]()}
          </Button>
        </div>
      ) : null}
      {ready?.canWrite ? (
        <IdeaProposeDialog
          open={proposing}
          onOpenChange={setProposing}
          onSaved={() => {
            wrote.current = true;
            refresh();
          }}
          m={m}
        />
      ) : null}
      {ready && !stored ? (
        // The client side is given the published pages only: before that, nothing; after, not this one.
        <p>{m[ready.published ? "idea.page.notShared" : "idea.page.notPublished"]()}</p>
      ) : null}
    </div>
  );
}
