/**
 * `@koklo/kit`: the only public API to write a Koklo module or connector (ADR 0004). This server entry depends on
 * zod alone: no HTTP framework, no database driver, no UI library (checked by `test/purity.test.ts`).
 */
export { z } from "zod";
export type { App, AppDefinition, AppRoute, AppView, LoadComponent, SidebarItem } from "./app.ts";
export { defineApp } from "./app.ts";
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
  EnqueueOptions,
  KitCall,
  KitDatabase,
  KitEmit,
  KitJobs,
  KitLogger,
  KitMail,
  KitStorage,
  KitVault,
  MailMessage,
  MessageRef,
  OperationContext,
  StoredObject,
} from "./context.ts";
export type { KitErrorCode, KitErrorOptions, MessageParams } from "./errors.ts";
export {
  Conflict,
  errorMessage,
  Forbidden,
  Invalid,
  isKitError,
  KitError,
  KitManifestError,
  NotFound,
} from "./errors.ts";
export type { BoundMessages, Locale, MessageCatalog, Translate, Translator } from "./i18n.ts";
export {
  BASE_LOCALE,
  bindMessages,
  createTranslator,
  FALLBACK_LOCALE,
  interfaceLanguage,
  LOCALES,
  resolveLocale,
  textDirection,
} from "./i18n.ts";
export type { AnyJob, Job, JobDefinition } from "./job.ts";
export { defineJob } from "./job.ts";
export { kitMessages } from "./messages.ts";
export type {
  AnyModule,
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
  OperationOutput,
  OperationRunArgs,
} from "./operation.ts";
export { defineOperation, OPERATION_EFFECTS, runOperation } from "./operation.ts";
export type { ValidatedModules, ValidateModulesOptions } from "./validate.ts";
export { manifestIssues, validateModules } from "./validate.ts";
export type { Widget, WidgetDefinition, WidgetEmptyState, WidgetSize } from "./widget.ts";
export { defineWidget, WIDGET_SIZES } from "./widget.ts";
