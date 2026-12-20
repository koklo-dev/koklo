import type { LlmProviderId } from "@koklo/domain";
import type { KokloLanguageModel } from "../sdk/conversation.ts";
import { SdkLlmProvider } from "../sdk/sdk-provider.ts";

/**
 * The SDK adapter of a provider whose conversation model is the given one: for tests that drive the real router and
 * budget (`providerFor`) without a network.
 */
export class ScriptedConversationProvider extends SdkLlmProvider {
  readonly #model: KokloLanguageModel;

  constructor(id: LlmProviderId, model: KokloLanguageModel) {
    super(id);
    this.#model = model;
  }

  override async languageModel(): Promise<KokloLanguageModel> {
    return this.#model;
  }
}
