import {
  type LlmErrorDiagnostic,
  type LlmProviderId,
  LlmProviderUnavailableError,
} from "@koklo/domain";

export type CallOperation = "complete" | "stream";

/** Context of an error: the provider and the operation, never a cause, a header or a body. */
export interface ErrorContext {
  readonly provider: LlmProviderId;
  readonly operation: CallOperation;
}

export const diagnosticOf = (context: ErrorContext, status?: number): LlmErrorDiagnostic => ({
  operation: context.operation,
  provider: context.provider,
  ...(status === undefined ? {} : { status }),
});

/** Response unusable or refused by the adapter (size, shape, unexpected block). */
export const unavailable = (context: ErrorContext, status?: number): LlmProviderUnavailableError =>
  new LlmProviderUnavailableError(diagnosticOf(context, status));
