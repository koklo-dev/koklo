import { useModuleHost } from "@koklo/shell";
import { useCallback, useEffect, useState } from "react";
import type { CommentView } from "../../operations/comments.ts";

export type CommentsState =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | {
      readonly phase: "ready";
      readonly comments: readonly CommentView[];
      readonly agency: string;
      readonly canComment: boolean;
      readonly canReply: boolean;
    };

interface CommentsOut {
  comments: CommentView[];
  agency: string;
  canComment: boolean;
  canReply: boolean;
}

/**
 * The comments of the open project (`idea.comments`): read again by `reload` (after a failure) and by `refresh` (after
 * writing, without blanking what is on screen). The server decides what the person sees: a client gets her own
 * threads, the team gets all of them.
 */
export function useComments(enabled = true): {
  state: CommentsState;
  reload(): void;
  refresh(): Promise<void>;
} {
  const host = useModuleHost();
  const [state, setState] = useState<CommentsState>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  const read = useCallback(
    () => host.call<CommentsOut>("idea.comments", { projectId: host.projectId }),
    [host],
  );
  // `attempt` only re-runs the read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the dependency is the retry counter
  useEffect(() => {
    if (!host.projectId || !enabled) return;
    let live = true;
    setState({ phase: "loading" });
    read().then(
      (out) => live && setState({ phase: "ready", ...out }),
      () => live && setState({ phase: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [read, host.projectId, attempt, enabled]);
  const refresh = useCallback(
    () =>
      read().then(
        (out) => setState({ phase: "ready", ...out }),
        () => undefined,
      ),
    [read],
  );
  return { state, reload: () => setAttempt((count) => count + 1), refresh };
}

/** The initials of a name, for the round mark before a message ("Marie Lefèvre" is "ML"). */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = [words[0], words.length > 1 ? words[words.length - 1] : undefined].flatMap(
    (word) => (word ? [Array.from(word)[0] ?? ""] : []),
  );
  return letters.join("").toLocaleUpperCase();
}
