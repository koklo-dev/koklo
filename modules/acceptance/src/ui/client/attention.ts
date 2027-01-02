import { bindMessages, type ClientAttentionItem } from "@koklo/kit";
import { acceptanceMessages } from "../../messages.ts";

/**
 * What waits for her on her desktop (the card of what waits for her opinion), read from `acceptance.clientWindow`:
 * while her campaign is open, the trials left to play (five of twelve on board FinMarieEssais, KO-1012) and the report
 * to sign, said but not yet possible; once the team sent the report, the report to sign (KO-1009); nothing before a
 * campaign nor once she signed.
 */
export default function acceptanceAttention(
  output: unknown,
  locale: string,
): ClientAttentionItem[] {
  const campaign = (
    output as {
      campaign?: { state?: string; played?: number; total?: number; minutes?: number } | null;
    } | null
  )?.campaign;
  const m = bindMessages(acceptanceMessages, locale);
  if (campaign?.state === "sent") {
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
  if (campaign?.state !== "open") return [];
  const played = campaign.played ?? 0;
  const total = campaign.total ?? 0;
  const left = total - played;
  return [
    ...(left > 0
      ? [
          {
            id: "acceptance-trials",
            path: "/",
            title: m["acceptance.client.tryTitle"]({ left }),
            detail: m["acceptance.client.tryDetail"]({
              played,
              total,
              minutes: campaign.minutes ?? 0,
            }),
            action: m["acceptance.client.tryAction"](),
          },
        ]
      : []),
    {
      id: "acceptance-sign",
      title: m["acceptance.client.signAction"](),
      detail:
        left > 0 ? m["acceptance.client.signLater"]({ total }) : m["acceptance.client.signWait"](),
      disabled: true,
    },
  ];
}
