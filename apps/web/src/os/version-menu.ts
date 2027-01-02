import type { AnyModule, Translate } from "@koklo/kit";
import type { CrumbVersions, ShellAppStatus } from "@koklo/shell";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { retryAfterOf, sharedQuery } from "../lib/shared-reads.ts";

/** The Versions app's key on the desktop, and its pages the badge's menu opens (KO-601). */
export const VERSIONS = "versions";
export const ALL_VERSIONS_PAGE = "/all";
/** `Toutes les versions` with the "Nouvelle version" dialog open. */
export const NEW_VERSION_PAGE = "/all?new=1";

/** The words of a version's state, as the Versions module's catalog has them. */
const STATE_KEYS: Readonly<Record<string, string>> = {
  ideas: "versions.state.ideas",
  framing: "versions.state.framing",
  with_client: "versions.state.withClient",
  changes_requested: "versions.state.changesRequested",
  validated: "versions.state.validated",
  construction: "versions.state.construction",
  acceptance: "versions.state.acceptance",
  delivered: "versions.state.delivered",
};

/** What the desktop reads of `versions.list` (`core/platform`'s spec). */
export interface DeskVersions {
  readonly versions: readonly {
    readonly number: string;
    readonly state: string;
    readonly current: boolean;
    readonly content: { readonly planned: number };
    /** The client signed its acceptance report (KO-1012: "recette signée"). */
    readonly accepted?: boolean;
  }[];
  readonly canManage: boolean;
  readonly followed: string | null;
}

/**
 * The project's versions for the badge's menu and the Versions tile (KO-603), the shared read of `versions.list` the
 * Versions window and the project's card read too (KO-1280), read when the instance has the Versions
 * module and a project is open. A person refused the versions (no `versions.read`) gets nothing: the badge keeps its
 * list of projects.
 */
export function useDeskVersions(
  projectId: string | undefined,
  modules: readonly AnyModule[],
): DeskVersions | undefined {
  const present = modules.some((module) => module.id === VERSIONS);
  const read = useQuery({
    ...sharedQuery<DeskVersions>("versions.list", { projectId }),
    enabled: projectId !== undefined && present,
  });
  // A read the rate limit refused keeps the menu it had (KO-1280); any other refusal takes it away.
  const refused = read.isError && retryAfterOf(read.error) === undefined;
  return projectId !== undefined && present && !refused ? read.data : undefined;
}

/**
 * A version's state in words ("en cadrage"), "recette signée" once the client signed its acceptance report (KO-1012);
 * the bare state for one the catalog does not know.
 */
export const stateWordOf = (t: Translate, state: string, accepted = false): string =>
  state === "acceptance" && accepted
    ? t("versions.state.accepted")
    : STATE_KEYS[state]
      ? t(STATE_KEYS[state])
      : state;

/**
 * The badge's menu (board FinParMenu): the open versions, each with what is planned for it and its state, the followed
 * one checked, then all the versions and, for who may open one, a new version.
 */
export function versionMenuOf(
  t: Translate,
  list: DeskVersions,
  actions: { follow(number: string): void; open(page: string): void },
): CrumbVersions {
  const open = list.versions.filter((version) => version.state !== "delivered");
  return {
    intro: t("versions.badge.intro"),
    label: t("versions.badge.label"),
    followed: list.followed ?? undefined,
    items: open.map((version) => ({
      id: version.number,
      label: t("versions.trail.version", { version: version.number }),
      detail: t("versions.badge.planned", { count: version.content.planned }),
      state: stateWordOf(t, version.state, version.accepted),
    })),
    onFollow: actions.follow,
    actions: [
      {
        id: "all",
        label: t("versions.sidebar.all"),
        icon: "stacks",
        onSelect: () => actions.open(ALL_VERSIONS_PAGE),
      },
      ...(list.canManage
        ? [
            {
              id: "new",
              label: t("versions.all.create"),
              icon: "add",
              onSelect: () => actions.open(NEW_VERSION_PAGE),
            },
          ]
        : []),
    ],
  };
}

/** The followed version's line under the Versions tile ("v0.2.0 en cadrage", boards FinParBureauV2, FinParMenu). */
export function versionsTileOf(t: Translate, list: DeskVersions): ShellAppStatus | undefined {
  const followed = list.versions.find((version) => version.number === list.followed);
  if (!followed) return undefined;
  return {
    line: t("versions.tile.line", {
      version: followed.number,
      state: stateWordOf(t, followed.state, followed.accepted),
    }),
  };
}

/**
 * The badge's words for the followed version: a version after the first says its state as the Versions app does ("v0.3.0
 * · à cadrer"); the first keeps the project's stage, which knows whether the idea is published, until the client signed
 * its acceptance report ("v0.1.0 · recette signée", KO-1012).
 */
export function useFollowedBadge(
  t: Translate,
  list: DeskVersions | undefined,
  line: (version: string, state: string) => string,
): string | undefined {
  return useMemo(() => {
    const followed = list?.versions.find((version) => version.number === list.followed);
    if (!list || !followed) return undefined;
    const signed = followed.state === "acceptance" && followed.accepted === true;
    if (followed === list.versions[0] && !signed) return undefined;
    return line(followed.number, stateWordOf(t, followed.state, followed.accepted));
  }, [t, list, line]);
}
