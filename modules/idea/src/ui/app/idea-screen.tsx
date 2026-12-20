import { bindMessages } from "@koklo/kit";
import { type AppWindowProps, useModuleHost } from "@koklo/shell";
import { Button, useFormat } from "@koklo/ui";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { type IdeaPageState, REQUIRED_PAGE } from "../../domain/pages.ts";
import { ideaMessages } from "../../messages.ts";
import { pageOfPath } from "./labels.ts";
import { PageEditor } from "./page-editor.tsx";
import { PublishBanner, type Published } from "./publish-banner.tsx";

// The window's own layout, from the board's tokens (a module ships no stylesheet: its build is plain TypeScript).
const PAGE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 20,
  maxInlineSize: 720,
  padding: 24,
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
      /** The frozen version of the idea; null while it is a draft. */
      readonly published: Published | null;
    };

/**
 * The idea's pages from `idea.get`, read again by "Try again" and each time another page is shown, so a page is never
 * opened on what it held before it was last saved.
 */
function useIdea(page: string): { load: Load; reload(): void } {
  const host = useModuleHost();
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  // `attempt` and `page` only re-run the read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the dependencies are the retry counter and the page shown
  useEffect(() => {
    if (!host.projectId) return;
    let live = true;
    setLoad({ phase: "loading" });
    host
      .call<{ pages: IdeaPageState[]; canWrite: boolean; published: Published | null }>(
        "idea.get",
        { projectId: host.projectId },
      )
      .then(
        ({ pages, canWrite, published }) =>
          live && setLoad({ phase: "ready", pages, canWrite, published }),
        () => live && setLoad({ phase: "failed" }),
      );
    return () => {
      live = false;
    };
  }, [host, attempt, page]);
  return { load, reload: () => setAttempt((count) => count + 1) };
}

/**
 * The window of the Idea: one page per sidebar entry, chosen by the path. The page's text is edited in place and saved
 * as it is typed (`idea.updatePage`); the team can set an optional page aside and bring it back. Every text comes from
 * the catalog; the Koklo proposal button is only shown, KO-205 wires it.
 */
export default function IdeaScreen({ path }: AppWindowProps) {
  // The desktop sets the reader's locale for every window.
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(ideaMessages, locale), [locale]);
  const host = useModuleHost();
  const id = pageOfPath(path);
  const { load, reload } = useIdea(id);
  const ready = load.phase === "ready" ? load : undefined;
  const stored = ready?.pages.find((page) => page.id === id);
  // The need as it is being typed: the publish button follows it, not only what was saved.
  const [typedNeed, setTypedNeed] = useState<string | null>(null);
  const saveCurrent = useRef<(() => Promise<boolean>) | null>(null);
  const savedNeed = ready?.pages.find((page) => page.id === REQUIRED_PAGE)?.contentMd ?? "";
  const needFilled = (typedNeed ?? savedNeed).trim() !== "";
  const link = {
    onText: id === REQUIRED_PAGE ? setTypedNeed : () => undefined,
    flush: saveCurrent,
  };
  return (
    <div style={PAGE}>
      {ready ? (
        <PublishBanner
          m={m}
          canWrite={ready.canWrite}
          published={ready.published}
          needFilled={needFilled}
          saveFirst={() => saveCurrent.current?.() ?? Promise.resolve(true)}
          publish={() =>
            host.call("idea.publish", { projectId: host.projectId }).then(() => undefined)
          }
          onDone={reload}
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
          key={`${host.projectId}/${id}`}
          page={stored}
          canWrite={ready?.canWrite === true}
          m={m}
          link={link}
        />
      ) : null}
      {ready && !stored ? (
        // The client side is given the published pages only: before that, nothing; after, not this one.
        <p>{m[ready.published ? "idea.page.notShared" : "idea.page.notPublished"]()}</p>
      ) : null}
    </div>
  );
}
