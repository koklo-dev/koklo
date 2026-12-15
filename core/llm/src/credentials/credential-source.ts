import type { AiCredentialSource, LlmProviderId, ResolvedCredential } from "@koklo/domain";
import { assertSafeBaseUrl } from "../common/ssrf.ts";
import { LlmCredentialUnavailableError } from "./errors.ts";
import type { LlmCredentialResolver } from "./resolver.ts";

const isUnsafeBaseUrl = (error: unknown): boolean =>
  error instanceof Error && error.name === "UnsafeBaseUrlError";

/**
 * The AI engine's only key door: adapts the resolver (key decrypted on demand, opaque) to the
 * `AiCredentialSource` port. A missing, invalidated or unreadable key, or a base address that has become dangerous
 * (anti-SSRF guard replayed on the call), gives "no key": the engine moves on to the next candidate.
 * Any other error (database unavailable) goes up.
 */
export class ResolverCredentialSource implements AiCredentialSource {
  constructor(private readonly resolver: LlmCredentialResolver) {}

  async resolve(
    organizationId: string,
    provider: LlmProviderId,
  ): Promise<ResolvedCredential | undefined> {
    try {
      const resolved = await this.resolver.resolve(organizationId, provider);
      if (resolved.baseUrl !== undefined) assertSafeBaseUrl(resolved.baseUrl);
      return {
        credential: resolved.credential,
        ...(resolved.baseUrl === undefined ? {} : { baseUrl: resolved.baseUrl }),
        ...(resolved.defaultModel === undefined ? {} : { defaultModel: resolved.defaultModel }),
        revision: resolved.revision,
      };
    } catch (error) {
      if (error instanceof LlmCredentialUnavailableError || isUnsafeBaseUrl(error)) {
        return undefined;
      }
      throw error;
    }
  }
}
