/**
 * `@koklo/events`: module events and the activity log (KO-007), shared by the API (the doors write events and log
 * entries) and the worker (it runs subscribers). Kept apart from `core/platform`, which still holds the legacy oRPC
 * contract and may not depend on the database; it joins the platform when the doors are generated (KO-003).
 */
export { type EventCatalog, eventCatalogOf, moduleIdOf } from "./catalog.ts";
export { createEmit, type EventNotice, MODULE_EVENTS_CHANNEL } from "./emit.ts";
export {
  clearGithubTokenExpired,
  GITHUB_TOKEN_NOTICE,
  markGithubTokenExpired,
} from "./github-token.ts";
export {
  type NewNotification,
  NOTIFICATIONS_CHANNEL,
  type NotificationNotice,
  notifyPerson,
} from "./notify.ts";
export { type EventRuntime, type OperationCall, performOperation } from "./perform.ts";
export { type ActionScope, actorOfColumns, scopeColumns, scopeOf } from "./scope.ts";
export {
  type DeliveryJob,
  type DeliveryJobInfo,
  deliveryId,
  dispatchPendingEvents,
  SUBSCRIPTION_TRIES,
  type SubscriptionWorker,
  type SubscriptionWorkerOptions,
  startSubscriptionWorker,
  subscriptionQueue,
} from "./subscriptions.ts";
