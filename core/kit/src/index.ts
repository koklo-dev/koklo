/**
 * `@koklo/kit`: the only public API to write a Koklo module or connector (ADR 0004). This server entry depends on
 * zod alone: no HTTP framework, no database driver, no UI library (checked by `test/purity.test.ts`).
 */

// A module writes its agent instructions with `trusted` (ADR 0011): the Kit re-exports it, a module imports only the Kit.
export { type Trusted, trusted } from "@koklo/domain";
export { z } from "zod";
export type { AccessPath, AccessPolicy, AccessPolicyOptions, RoleRef } from "./access.ts";
export { createAccessPolicy } from "./access.ts";
export type {
  App,
  AppDefinition,
  AppRoute,
  AppView,
  ClientAppDefinition,
  ClientAttention,
  ClientAttentionItem,
  ClientGroupDefinition,
  DesktopPage,
  DesktopPlacement,
  JourneyStage,
  LoadComponent,
  SidebarItem,
  SidebarSection,
  SidebarSectionProps,
} from "./app.ts";
export { DESKTOP_PAGES, defineApp, JOURNEY_STAGES, journeyEvent } from "./app.ts";
export {
  type ClientChange,
  type ClientChanges,
  type ClientValidationParticipation,
  type ClientValidationProgress,
  clientChange,
  clientChangeAnswerInput,
  clientChangesInput,
  clientChangesOutput,
  clientValidationProgressInput,
  clientValidationProgressOutput,
  MAX_CLIENT_CHANGE_LENGTH,
} from "./client-validation.ts";
export {
  clientGroupsOf,
  clientModulesOf,
  type JoiningGroup,
  reachedJourneyEvents,
  stageReached,
} from "./client-view.ts";
export type {
  ApiKeyAuth,
  Connector,
  ConnectorAuth,
  ConnectorDefinition,
  ConnectorLimits,
  NoAuth,
  OAuth2Auth,
  WebhookDefinition,
} from "./connector.ts";
export { defineConnector, defineWebhook } from "./connector.ts";
export type {
  Actor,
  CheckRunRequest,
  CheckRunState,
  Door,
  EmittedEvent,
  EnqueueOptions,
  KitAgent,
  KitCall,
  KitChecks,
  KitDatabase,
  KitDraftOutcome,
  KitDraftRequest,
  KitEmit,
  KitJobs,
  KitLogger,
  KitMail,
  KitPeople,
  KitProposalOutcome,
  KitProposalRequest,
  KitSpec,
  KitSpecChange,
  KitSpecEvolution,
  KitSpecFile,
  KitSpecItem,
  KitSpecSnapshotItem,
  KitSpecVersion,
  KitStorage,
  KitVault,
  KitVersionState,
  MailContent,
  MailMessage,
  MessageRef,
  NoticeRecipients,
  OperationContext,
  PeopleNotice,
  StoredObject,
} from "./context.ts";
export { authorMessage, CHECK_RUN_STATES, DOORS } from "./context.ts";
export {
  compareVersionNumbers,
  DELIVERABLE_NO_GROUP,
  DELIVERABLE_PAGE_SIZE,
  DELIVERABLE_SECTION_KINDS,
  type DeliverableCheckContext,
  type DeliverableDefinition,
  type DeliverableEngine,
  type DeliverableGroups,
  type DeliverableItemDefinition,
  type DeliverableItemPage,
  type DeliverableItemRow,
  type DeliverableItemsPage,
  type DeliverableOverview,
  type DeliverableSectionDefinition,
  type DeliverableSectionKind,
  type DeliverableSheetContext,
  type DeliverableSheetRow,
  type DeliverableTable,
  defineDeliverable,
  deliverableItemRow,
  deliverableRoutes,
  RESERVED_SECTION_KINDS,
} from "./deliverable.ts";
export {
  DELIVERABLE_LEFT_OUT_REASONS,
  DELIVERABLE_PROPOSAL_LIMITS,
  type DeliverableProposalAnswer,
  type DeliverableProposalDefinition,
  type DeliverableProposalKind,
  type DeliverableSelection,
  deliverableAnswerSchema,
  deliverableProposalAnswer,
  readDeliverableAnswer,
  selectDeliverableProposal,
} from "./deliverable-proposal.ts";
export {
  DELIVERABLE_PROPOSAL_DEPTHS,
  DELIVERABLE_RUN_STALE_MINUTES,
  DELIVERABLE_RUN_STATES,
  type DeliverableLeftOut,
  type DeliverableProposalDepth,
  type DeliverableRun,
  type DeliverableRunState,
  type DeliverableRunsTable,
  defineDeliverableRuns,
  deliverableRunsPrivacy,
  deliverableRunWriting,
  latestDeliverableRun,
} from "./deliverable-runs.ts";
export {
  clientVersionOf,
  type DeliverableClientSummary,
  type DeliverableContent,
  type DeliverableSummaryDefinition,
  type DeliverableSummaryRead,
  SUMMARY_BY_KOKLO,
  SUMMARY_POINTS,
} from "./deliverable-summary.ts";
export {
  DELIVERABLE_LOOKS,
  DELIVERABLE_UNITS,
  DELIVERABLES,
  type Deliverable,
  type DeliverableUnit,
} from "./deliverables.ts";
export type {
  KitErrorCode,
  KitErrorOptions,
  MessageParams,
  RateLimitedOptions,
} from "./errors.ts";
export {
  Conflict,
  errorMessage,
  Forbidden,
  Invalid,
  isKitError,
  KitError,
  KitManifestError,
  NotFound,
  RateLimited,
} from "./errors.ts";
export type {
  CalendarDate,
  DateStyle,
  DurationOptions,
  Formatter,
  InstantInput,
  Money,
  RelativeTimeOptions,
} from "./format.ts";
export { createFormatter } from "./format.ts";
export {
  type DeliverableMeasure,
  defineFramingState,
  deliverableMeasure,
  FRAMING_STATE_OPERATION_NAME,
  type FramingParticipation,
  type FramingState,
  type FramingStateDefinition,
  type FramingStateInput,
  framingStateInput,
  framingStateOutput,
} from "./framing.ts";
export type {
  BoundMessages,
  Locale,
  MessageCatalog,
  MessageKeyOf,
  MessageParamsOf,
  StoredParam,
  Translate,
  Translator,
} from "./i18n.ts";
export {
  BASE_LOCALE,
  bindMessages,
  createTranslator,
  FALLBACK_LOCALE,
  interfaceLanguage,
  LOCALES,
  messagesOf,
  resolveLocale,
  textDirection,
} from "./i18n.ts";
export type { AnyJob, Job, JobDefinition } from "./job.ts";
export { defineJob } from "./job.ts";
export { kitMessages } from "./messages.ts";
export type {
  AnyModule,
  AvailabilityStep,
  AvailableWhen,
  EntityKindRef,
  KitModule,
  ModuleDefinition,
  TableRef,
} from "./module.ts";
export { defineModule } from "./module.ts";
export { isKebabCase } from "./naming.ts";
export type {
  AnyOperation,
  Operation,
  OperationDefinition,
  OperationEffect,
  OperationInput,
  OperationLogArgs,
  OperationOutput,
  OperationRunArgs,
} from "./operation.ts";
export {
  activityMessageOf,
  defineOperation,
  isHumanOnly,
  OPERATION_EFFECTS,
  parseOperationInput,
  refuseHumanOnly,
  runOperation,
  runParsedOperation,
} from "./operation.ts";
export {
  cityOfTimeZone,
  isReservedSlug,
  isValidSlug,
  SLUG_MAX,
  SLUG_MIN,
  slugFromName,
  slugFromTyping,
  slugSchema,
} from "./organization-slug.ts";
export type {
  OrganizationDefaults,
  PersonPreferences,
  RequestPreferences,
  ResolvedPreferences,
} from "./preferences.ts";
export {
  canonicalTimeZone,
  FALLBACK_TIME_ZONE,
  formatRegionSchema,
  isSupportedTimeZone,
  localeSchema,
  resolvePreferences,
  TIME_ZONE_HEADER,
  timeZoneSchema,
} from "./preferences.ts";
export type {
  OrganizationPrivacyArgs,
  PersonPrivacyArgs,
  PrivacyContext,
  PrivacyFiles,
  PrivacyHandlers,
  PrivacyPerson,
} from "./privacy.ts";
export {
  definePrivacy,
  holdsNoPersonData,
  isPersonColumnName,
  PERSON_COLUMN_NAME,
  privacyIssues,
  tablePrivacy,
} from "./privacy.ts";
export type {
  OrganizationProposalDefinition,
  OrganizationProposalInput,
  ProposalCard,
  ProposalDefinition,
  ProposalInput,
  ProposalItemContent,
  ProposalOutput,
  ProposalPlan,
} from "./proposal.ts";
export {
  askKoklo,
  defineOrganizationProposal,
  defineProposal,
  isDeliverableProposal,
  isProposalOperation,
  NESTED_AGENT,
  organizationProposalInput,
  PROPOSAL_DEPTHS,
  PROPOSAL_OVER_LIMIT_REASON,
  PROPOSE_OPERATION_NAME,
  proposalCard,
  proposalEdit,
  proposalInput,
  proposalOperationOf,
  proposalOutput,
  withAgent,
} from "./proposal.ts";
export {
  isRequestId,
  newRequestId,
  REQUEST_ID_HEADER,
  requestIdOf,
  supportCode,
  tagRequestId,
} from "./request-id.ts";
export type {
  ReviewAcceptGroup,
  ReviewAcceptGroupDefinition,
  ReviewAcceptGroupInput,
  ReviewAcceptProposal,
  ReviewAcceptProposalDefinition,
  ReviewAcceptProposalInput,
  ReviewableDeliverable,
  ReviewDismissProposal,
  ReviewDismissProposalDefinition,
  ReviewDismissProposalInput,
  ReviewGroups,
  ReviewGroupsDefinition,
  ReviewGroupsInput,
  ReviewParticipation,
  ReviewProposal,
  ReviewProposalDefinition,
  ReviewProposalInput,
  ReviewSheet,
  ReviewSummary,
  ReviewSummaryDefinition,
  ReviewSummaryInput,
} from "./review.ts";
export {
  defineReviewAcceptGroup,
  defineReviewAcceptProposal,
  defineReviewDismissProposal,
  defineReviewGroups,
  defineReviewProposal,
  defineReviewSummary,
  REVIEW_ACCEPT_GROUP_OPERATION_NAME,
  REVIEW_ACCEPT_PROPOSAL_OPERATION_NAME,
  REVIEW_DISMISS_PROPOSAL_OPERATION_NAME,
  REVIEW_GROUPS_OPERATION_NAME,
  REVIEW_PROPOSAL_OPERATION_NAME,
  REVIEW_SUMMARY_OPERATION_NAME,
  REVIEWABLE_DELIVERABLES,
  reviewAcceptGroupInput,
  reviewAcceptGroupOutput,
  reviewAcceptProposalInput,
  reviewAcceptProposalOutput,
  reviewDismissProposalInput,
  reviewDismissProposalOutput,
  reviewGroupsInput,
  reviewGroupsOutput,
  reviewProposalInput,
  reviewProposalOutput,
  reviewSheet,
  reviewSummaryInput,
  reviewSummaryOutput,
} from "./review.ts";
export type { SearchDefinition, SearchInput, SearchOutput, SearchResult } from "./search.ts";
export {
  defineSearch,
  SEARCH_LIMIT,
  SEARCH_OPERATION_NAME,
  searchInput,
  searchOperationOf,
  searchOutput,
  searchResult,
} from "./search.ts";
export type {
  DemoPerson,
  DemoPersonKey,
  KitSeed,
  SeedArgs,
  SeedDefinition,
  SeedPlan,
  SeedSpec,
  SeedStateDefinition,
  SeedStateEntry,
  SeedStep,
  SeedWorld,
} from "./seed.ts";
export {
  CORE_SEED_STATES,
  DEMO_PEOPLE,
  defineSeed,
  seedPlanOf,
  seedStateIssues,
  seedStatesOf,
} from "./seed.ts";
export type {
  GrantScope,
  RoleDefinition,
  SpaceTemplate,
  SpaceTemplateDefinition,
} from "./space.ts";
export {
  defineSpaceTemplate,
  GRANT_SCOPES,
  permissionMatches,
  permissionsOfRole,
  spaceTemplateIssues,
  splitPermission,
  validateSpaceTemplates,
} from "./space.ts";
export {
  CORE_PERMISSIONS,
  clientSpace,
  ORGANIZATION_ROLES,
  productSpace,
  SHIPPED_SPACE_TEMPLATES,
} from "./space-templates.ts";
export { SPEC_BUSY, specLockName, waitForLock } from "./spec-lock.ts";
export type {
  AnySubscription,
  Subscription,
  SubscriptionDefinition,
  SubscriptionRunArgs,
} from "./subscription.ts";
export { defineSubscription } from "./subscription.ts";
export type {
  AnyColumn,
  AnyTable,
  ChangesOf,
  Column,
  ColumnDefault,
  ColumnSpec,
  Columns,
  ColumnType,
  KitTable,
  NewRowOf,
  OnDelete,
  RowOf,
  SelectQuery,
  TableColumn,
  TableIndex,
  TableOptions,
  TableScope,
  WhereOf,
} from "./table.ts";
export {
  bigint,
  boolean,
  COLUMN_TYPES,
  date,
  defineTable,
  integer,
  json,
  money,
  moneySchema,
  person,
  snakeCase,
  TABLE_SCOPES,
  TABLE_SYSTEM_COLUMNS,
  text,
  timestamp,
  uuid,
} from "./table.ts";
export {
  featureTagOf,
  REPORT_TESTS_MAX,
  type ReportedTest,
  reportedTest,
  scenarioTagsOf,
  TEST_TAGS_MAX,
} from "./test-report.ts";
export type { ValidatedModules, ValidateModulesOptions } from "./validate.ts";
export { manifestIssues, validateModules } from "./validate.ts";
export {
  type VersionChangesParticipation,
  type VersionDiff,
  type VersionDiffChange,
  type VersionDiffLine,
  type VersionRequests,
  versionDiffChange,
  versionDiffInput,
  versionDiffLine,
  versionDiffMockup,
  versionDiffOutput,
  versionRequestsInput,
  versionRequestsOutput,
} from "./version-changes.ts";
export type { Widget, WidgetDefinition, WidgetEmptyState, WidgetSize } from "./widget.ts";
export { defineWidget, WIDGET_SIZES } from "./widget.ts";
