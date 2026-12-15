import type { LlmProviderId } from "@koklo/domain";

/**
 * Associated data of the encryption of a BYOK key: `llm:v1:<organization_id>:<provider>`. Derived on
 * each call, never stored: a row copied to another organization or another
 * provider becomes unreadable.
 */
export function llmCredentialAad(organizationId: string, provider: LlmProviderId): string {
  return `llm:v1:${organizationId}:${provider}`;
}
