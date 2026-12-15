import { SdkLlmProvider, type SdkProviderOptions } from "../sdk/sdk-provider.ts";

export type AnthropicProviderOptions = Pick<SdkProviderOptions, "fetch">;

/** Anthropic adapter of the `LlmProvider` port: the SDK with the common guarantees (ADR 0015). */
export class AnthropicProvider extends SdkLlmProvider {
  constructor(options: AnthropicProviderOptions = {}) {
    super("anthropic", options);
  }
}
