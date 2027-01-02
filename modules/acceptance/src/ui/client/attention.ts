import { bindMessages, type ClientAttentionItem } from "@koklo/kit";
import { acceptanceMessages } from "../../messages.ts";

/**
 * What waits for her on her desktop (KO-1009, the card "Ce qui attend votre avis"): the acceptance report the team sent
 * her, once her campaign reads `sent` in `acceptance.trials`; nothing before it is sent nor once she signed.
 */
export default function acceptanceAttention(
  output: unknown,
  locale: string,
): ClientAttentionItem[] {
  const state = (output as { campaign?: { state?: string } | null } | null)?.campaign?.state;
  if (state !== "sent") return [];
  const m = bindMessages(acceptanceMessages, locale);
  return [
    {
      id: "acceptance-report",
      path: "/",
      title: m["acceptance.client.reportTitle"](),
      detail: m["acceptance.client.reportDetail"](),
      icon: "signature",
      action: m["acceptance.client.reportAction"](),
    },
  ];
}
