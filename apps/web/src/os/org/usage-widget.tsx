import type { MonthlyUsage } from "@koklo/contract";
import { Skeleton } from "@koklo/ui";
import { providerName } from "../../account/ai-providers.ts";
import { useLocale, useMessages, type WebMessages } from "../../lib/i18n.tsx";
import { useOrgData } from "./org-data.tsx";
import { OrgError } from "./org-error.tsx";
import "./org-widgets.css";

/** "1,2 M", "182 k", "950": tokens in the short form of the board, the figure written in the reader's language. */
export function compactTokens(count: number, locale: string, m: WebMessages): string {
  const figure = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: value < 10 ? 1 : 0 }).format(value);
  if (count >= 1_000_000) return m["web.org.usage.million"]({ value: figure(count / 1_000_000) });
  if (count >= 1_000) return m["web.org.usage.thousand"]({ value: figure(count / 1_000) });
  return new Intl.NumberFormat(locale).format(count);
}

/** How full the bar is, in percent: the tokens planned if the organization planned some, else the instance's ceiling. */
export function usageShare(usage: MonthlyUsage): number {
  const ratio = usage.plannedTokens
    ? usage.tokens / usage.plannedTokens
    : usage.capMicroUsd
      ? usage.costMicroUsd / usage.capMicroUsd
      : 0;
  return Math.max(0, Math.min(100, Math.round(ratio * 100)));
}

/**
 * "Koklo ce mois-ci" (FinOrg, FinOrgPremierJour): what Koklo used on the agency's key this month, and which key it is
 * (or which project leads, once usage is attributed to projects).
 */
export default function UsageWidget() {
  const m = useMessages();
  const locale = useLocale();
  const { usage, failures } = useOrgData();
  if (failures?.usage)
    return <OrgError message="web.org.error.usage" retry={failures.usage.retry} />;
  if (!usage) return <Skeleton width="60%" />;
  const provider = usage.keyProvider ? providerName(usage.keyProvider, m) : null;
  const lead = usage.leadingProject;
  const title = lead
    ? m["web.org.usage.leadTitle"]({ project: lead.name })
    : provider
      ? m["web.org.usage.keyTitle"]({ provider })
      : m["web.org.usage.noKeyTitle"]();
  const sub = lead
    ? m["web.org.usage.leadSub"]({ share: lead.share })
    : provider
      ? m["web.org.usage.keySub"]()
      : m["web.org.usage.noKeySub"]();
  const unit = usage.plannedTokens
    ? m["web.org.usage.unitPlanned"]({ planned: compactTokens(usage.plannedTokens, locale, m) })
    : m["web.org.usage.unit"]({ count: usage.tokens });
  return (
    <div className="org-widget">
      <span className="org-big">{compactTokens(usage.tokens, locale, m)}</span>
      <span className="org-unit">{unit}</span>
      <span aria-hidden="true" className="org-track">
        <span className="org-track__bar" style={{ inlineSize: `${usageShare(usage)}%` }} />
      </span>
      <span className="org-spacer" />
      <span className="org-lead org-lead--spaced">{title}</span>
      <p className="org-sub">{sub}</p>
    </div>
  );
}
