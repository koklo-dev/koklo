/**
 * `@koklo/shell`: the desktop every module plugs into (KO-010). Modules import it for `useShell` and the props of
 * their screens; `apps/web` renders `<Shell>` with the enabled modules.
 */

export {
  type ConflictLabels,
  ConflictList,
  type ConflictListProps,
} from "./components/conflict-list.tsx";
export { APPEARANCE_PATH, type DesktopMenuActions } from "./components/desktop-menu.tsx";
export { type FolderItem, FolderView, type FolderViewProps } from "./components/folder.tsx";
export { KokloTile, ModuleTile, type ModuleTileProps } from "./components/module-tile.tsx";
export { BANNER_DURATION } from "./components/notifications.tsx";
export type { Appearance } from "./components/quick-actions.tsx";
export { Shell, type ShellProps } from "./components/shell.tsx";
export { WidgetCount, WidgetTitle, WidgetTitleContext } from "./components/widget-count.tsx";
export {
  WindowBreadcrumb,
  type WindowBreadcrumbProps,
  type WindowCrumb,
} from "./components/window-breadcrumb.tsx";
export { useKokloPage, type WindowKokloPage } from "./components/window-koklo.tsx";
export { WindowPane } from "./components/window-pane.tsx";
export {
  type WindowSidebarEntry,
  WindowSidebarSection,
  type WindowSidebarSectionProps,
} from "./components/window-sidebar-section.tsx";
export { useWindowSubtitle } from "./components/window-subtitle.tsx";
export {
  type DeliverableAddress,
  deliverablePath,
  readDeliverableAddress,
} from "./deliverable/address.ts";
export {
  DeliverableClientScreen,
  DeliverableClientSection,
  measuresText,
  readClientPlace,
} from "./deliverable/client.tsx";
export {
  DeliverableWindow,
  type DeliverableWindowProps,
} from "./deliverable/deliverable-window.tsx";
export { useDeliverableTranslate } from "./deliverable/use-translate.ts";
export {
  type DeliverableClientView,
  type DeliverableColumnView,
  type DeliverableGo,
  type DeliverableItemDetailProps,
  type DeliverableItemPageProps,
  type DeliverableKindProps,
  type DeliverableKinds,
  type DeliverablePlace,
  type DeliverableSectionView,
  type DeliverableTranslate,
  type DeliverableView,
  defineDeliverableView,
  deliverableTranslate,
} from "./deliverable/view.ts";
export { type ShellMessages, shellMessages } from "./i18n.ts";
export { type ModuleHost, readOf, useModuleHost } from "./module-host.tsx";
export { type ShellApi, useShell } from "./shell-context.tsx";
export { matchPath, resolveRoute, startPath } from "./state/app-routes.ts";
export {
  appKey,
  type DesktopApp,
  type DesktopCatalog,
  type DesktopPageContent,
  type DesktopWidget,
  desktopCatalog,
} from "./state/desktop-catalog.ts";
export { BAR_EDGES, type BarEdge, EDGE_DISTANCE, edgeNear } from "./state/edges.ts";
export { avatarToneOf, formatWhen, initialsOf } from "./state/people.ts";
export {
  type KeyValueStorage,
  loadPlacements,
  placementsKey,
  savePlacements,
} from "./state/placement-storage.ts";
export { describeSync, type SyncView } from "./state/sync-view.ts";
export {
  closeWindow,
  type Frame,
  focusWindow,
  formatWindows,
  type OpenWindows,
  openWindow,
  type Placement,
  type Placements,
  parseWindows,
  type WindowsParams,
} from "./state/window-state.ts";
export type {
  AppWindowProps,
  Crumb,
  CrumbOption,
  CrumbVersion,
  CrumbVersions,
  KokloPanelApi,
  KokloPanelContext,
  KokloPanelMode,
  NavigateOptions,
  ShellAccount,
  ShellAppInfo,
  ShellAppStatus,
  ShellClientDesktop,
  ShellConflict,
  ShellJourneyStep,
  ShellNotification,
  ShellNotifications,
  ShellOrganization,
  ShellProject,
  ShellProjects,
  ShellSearch,
  ShellSearchGroup,
  ShellSearchItem,
  ShellSync,
  ShellSyncStatus,
  ShellWaitingItem,
  WidgetProps,
} from "./types.ts";
