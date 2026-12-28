import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type KeyValueStorage,
  loadPlacements,
  savePlacements,
} from "../state/placement-storage.ts";
import {
  closeWindow,
  cycleWindows,
  type Frame,
  focusWindow,
  formatWindows,
  frontWindow,
  type OpenWindows,
  type Placement,
  parseWindows,
  placementOf,
  type Size,
  updatePlacement,
  type WindowsParams,
} from "../state/window-state.ts";
import type { NavigateOptions } from "../types.ts";

export interface DesktopWindowsOptions {
  readonly windows: WindowsParams;
  readonly onWindowsChange: (next: WindowsParams, options?: NavigateOptions) => void;
  readonly isKnown: (key: string) => boolean;
  readonly personId: string;
  readonly storage: KeyValueStorage | undefined;
  readonly viewport: Size;
  readonly direction: "ltr" | "rtl";
  /** The page to keep in the address while this window is in front, if any. */
  readonly pathOf?: (key: string) => string | undefined;
}

/** Placements are remembered per person: they are read again when the person changes. */
function usePlacements(storage: KeyValueStorage | undefined, personId: string) {
  const [stored, setStored] = useState(() => ({
    personId,
    placements: loadPlacements(storage, personId),
  }));
  const current =
    stored.personId === personId
      ? stored
      : { personId, placements: loadPlacements(storage, personId) };
  if (current !== stored) setStored(current);
  useEffect(
    () => savePlacements(storage, current.personId, current.placements),
    [storage, current],
  );
  const update = useCallback(
    (change: (placements: typeof current.placements) => typeof current.placements) =>
      setStored((previous) => ({ ...previous, placements: change(previous.placements) })),
    [],
  );
  return [current.placements, update] as const;
}

/** Open windows come from the URL, their placements from the person's storage; every action updates both. */
export function useDesktopWindows(options: DesktopWindowsOptions) {
  const { windows, onWindowsChange, isKnown, viewport, direction } = options;
  const [placements, updatePlacements] = usePlacements(options.storage, options.personId);
  const state = useMemo(() => parseWindows(windows, isKnown), [windows, isKnown]);
  const placement = (key: string): Placement =>
    placementOf(placements, key, Math.max(0, state.order.indexOf(key)), viewport, direction);
  const commit = (next: OpenWindows, how?: NavigateOptions) => {
    const params = formatWindows(next);
    const at = params.f ? options.pathOf?.(params.f) : undefined;
    const written = at === undefined ? params : { ...params, at };
    // No second argument unless there is something to say: a host reads its absence as a new history entry.
    if (how) onWindowsChange(written, how);
    else onWindowsChange(written);
  };
  const change = (key: string, patch: Partial<Placement>) =>
    updatePlacements((all) => updatePlacement(all, key, placement(key), patch));

  const visibleAfter = (key: string) =>
    frontWindow(
      { order: state.order.filter((item) => item !== key), focused: undefined },
      placements,
    );

  return {
    state,
    placements,
    placement,
    front: frontWindow(state, placements),
    /** Writes the address again, when the page of the window in front changed. */
    remember(how?: NavigateOptions) {
      commit(state, how);
    },
    open(key: string) {
      if (placements[key]?.minimized) change(key, { minimized: false });
      commit(focusWindow(state, key));
    },
    focus(key: string) {
      if (state.focused !== key || state.order.at(-1) !== key) commit(focusWindow(state, key));
    },
    close(key: string) {
      if (placements[key]?.minimized) change(key, { minimized: false });
      commit(closeWindow(state, key));
    },
    minimize(key: string) {
      change(key, { minimized: true });
      commit({ order: state.order, focused: visibleAfter(key) });
    },
    /** Brings the next visible window to the front (the previous one backward); returns the window in front. */
    cycle(backward = false): string | undefined {
      const next = cycleWindows(state, placements, backward);
      if (next !== state) commit(next);
      return frontWindow(next, placements);
    },
    toggleFullScreen(key: string) {
      change(key, { fullScreen: !placement(key).fullScreen });
    },
    setFrame(key: string, frame: Frame) {
      change(key, frame);
    },
    showDesktop() {
      updatePlacements((all) =>
        state.order.reduce(
          (next, key) => updatePlacement(next, key, placement(key), { minimized: true }),
          all,
        ),
      );
    },
  };
}

export type DesktopWindows = ReturnType<typeof useDesktopWindows>;
