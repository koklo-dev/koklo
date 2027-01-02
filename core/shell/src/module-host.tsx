import type { ProposalDialogLabels } from "@koklo/ui";
import { createContext, type ReactNode, useContext } from "react";

/**
 * What a module's window needs from the app around the desktop: the open project, a way to run the module's
 * operations as the person signed in, and what the person may do. The shell knows nothing of the API: the host gives it.
 */
export interface ModuleHost {
  /** The open project; undefined on an organization's desktop. */
  readonly projectId: string | undefined;
  /**
   * The version of the open project the person's desktop follows (KO-603), `0.2.0`: picked in the badge's menu, else the
   * current one. Undefined while it is not known, or where the host does not say: a window then asks for the current
   * version, as the operations do when no version is named.
   */
  readonly version?: string;
  /**
   * Runs an operation (`idea.get`) for the open project's person, over the screen's door. Rejects with the error the
   * host's client throws; `operationErrorOf` (`@koklo/contract/client`) reads its message key.
   */
  call<Output = unknown>(operationId: string, input: unknown): Promise<Output>;
  /**
   * Runs a read operation shared with the other windows (KO-1280): the same operation and input read by several windows
   * after one change is fetched once, and its answer is kept until the project changes. What a window reads again after
   * `onChanged` goes through here; a poll, which wants a fresh answer each time, goes through `call`. Absent where the
   * host shares nothing: `readOf` falls back on `call`.
   */
  read?<Output = unknown>(operationId: string, input: unknown): Promise<Output>;
  /** Whether the person holds a permission (`idea.write`): a window leaves out what they cannot do. */
  can(permission: string): boolean;
  /** The message key and parameters of an operation's failure, or undefined for any other error. */
  errorOf(
    error: unknown,
  ): { readonly key: string; readonly params: Readonly<Record<string, unknown>> } | undefined;
  /**
   * The texts of the shared "Propose with Koklo" dialog, in the person's language: the words of the dialog are the
   * platform's, so a window gives them to `ProposalDialog` as they are (KO-208).
   */
  readonly proposalLabels: ProposalDialogLabels;
  /**
   * The person left the organization the window is about (the Team app's "Leave"): the host sends them out, reloading
   * who is signed in so the organization picker (or the first sign-in) replaces the desktop. Absent where the host has
   * no session to reload.
   */
  leftOrganization?(): void;
  /**
   * Opens one of the person's conversations in Koklo's panel (KO-405: the message Koklo writes when a run is done);
   * the window opens the panel itself. Absent where the host has no conversation.
   */
  showConversation?(conversationId: string): void;
  /** What the server said when a call failed, in the person's language; undefined for a failure with no message key. */
  proposalErrorText(error: unknown): string | undefined;
  /**
   * A window changed something the desktop shows about the project (a deliverable frozen, KO-407): the host reads it
   * again and tells whoever asked with `onChanged`. Absent where the host keeps nothing to read again.
   */
  changed?(): void;
  /** Calls `listener` after each `changed()`; gives the function that stops it. */
  onChanged?(listener: () => void): () => void;
}

const ModuleHostContext = createContext<ModuleHost | null>(null);

export function ModuleHostProvider({
  host,
  children,
}: {
  host: ModuleHost | undefined;
  children: ReactNode;
}) {
  return <ModuleHostContext.Provider value={host ?? null}>{children}</ModuleHostContext.Provider>;
}

/** The host's shared read (`ModuleHost.read`), or its `call` where it shares nothing. */
export function readOf(host: ModuleHost): ModuleHost["call"] {
  return host.read ?? host.call;
}

/** The host's services for a module's window; throws when the shell was given none. */
export function useModuleHost(): ModuleHost {
  const host = useContext(ModuleHostContext);
  if (!host) throw new Error("This window needs the host's `host` prop on <Shell>.");
  return host;
}
