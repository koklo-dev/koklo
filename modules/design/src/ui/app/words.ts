import type { bindMessages } from "@koklo/kit";
import { type HowStepId, howSteps, type SupportId } from "../../domain/spec.ts";
import type { designMessages } from "../../messages.ts";
import type { DesignOverview } from "../../operations/read.ts";

export type Messages = ReturnType<typeof bindMessages<typeof designMessages>>;
/** Formats an ISO instant as the boards' short day, "3 févr.". */
export type DayOf = (iso: string) => string;

export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The client's first name, or `la cliente` when the Design does not name her yet. */
export const clientOf = (m: Messages, data: DesignOverview) =>
  data.client ?? m["design.client.fallback"]();

const SUPPORT_NAMES = {
  phone: ["design.support.phone", "design.support.phoneLower"],
  desktop: ["design.support.desktop", "design.support.desktopLower"],
  tablet: ["design.support.tablet", "design.support.tabletLower"],
} as const;

export const supportName = (m: Messages, id: SupportId, lower = false) =>
  m[SUPPORT_NAMES[id][lower ? 1 : 0]]();

/**
 * "Charte validée par Marie · 3 écrans validés sur 14, 1 chez Marie, 1 à relire".
 * Once frozen (KO-711), the version and its day come first, then the screens the client validated.
 */
export function overviewLine(m: Messages, data: DesignOverview, day?: DayOf): string {
  const client = clientOf(m, data);
  if (data.frozenFor) {
    const version = data.frozenFor;
    const frozen =
      data.frozenAt && day
        ? m["design.line.frozen"]({ version, date: day(data.frozenAt) })
        : m["design.line.frozenNoDate"]({ version });
    return `${frozen} · ${m["design.line.frozenScreens"]({ count: data.screens.validated, client })}`;
  }
  const system = data.system
    ? {
        validated: m["design.line.systemValidated"]({ client }),
        accepted: data.system.changeRequested
          ? m["design.line.systemChange"]({ client: capitalized(client) })
          : data.system.sent
            ? m["design.line.systemSent"]({ client })
            : m["design.line.systemAccepted"]({ client }),
        proposed: m["design.line.systemProposed"](),
      }[data.system.state]
    : m["design.line.systemNone"]();
  const { total, validated, withClient, toReview } = data.screens;
  const screens =
    total === 0
      ? m["design.line.screensNone"]()
      : [
          m["design.line.screens"]({ validated, total }),
          ...(withClient > 0 ? [m["design.line.withClient"]({ count: withClient, client })] : []),
          ...(toReview > 0 ? [m["design.line.toReview"]({ count: toReview })] : []),
        ].join(", ");
  return `${system} · ${screens}`;
}

/** The Charte card's line. */
export function systemCardLine(m: Messages, data: DesignOverview, day: DayOf): string {
  const client = clientOf(m, data);
  const system = data.system;
  if (!system) return m["design.card.systemNone"]();
  if (system.state === "validated") {
    const at = system.validated?.at;
    // The sentence ends after the day: `le 3 févr. Les agents…`, never `févr.. Les`.
    return m["design.card.systemValidated"]({ client, date: at ? day(at).replace(/\.$/, "") : "" });
  }
  if (system.state === "accepted" && system.changeRequested) {
    return m["design.card.systemChange"]({ client: capitalized(client) });
  }
  if (system.state === "accepted" && system.sent) {
    return m["design.card.systemSent"]({ client, date: day(system.sent.at) });
  }
  return system.state === "accepted"
    ? m["design.card.systemAccepted"]({ client })
    : m["design.card.systemProposed"]();
}

/** "téléphone et ordinateur", "téléphone, ordinateur et tablette": names joined the French way. */
export function joined(m: Messages, names: readonly string[]): string | undefined {
  if (names.length === 0) return undefined;
  if (names.length === 1) return names[0];
  return m["design.support.and"]({
    first: names.slice(0, -1).join(", "),
    second: names.at(-1) ?? "",
  });
}

/** "téléphone et ordinateur": the supports the client validates on. */
function validatedOn(m: Messages, data: DesignOverview): string | undefined {
  return joined(
    m,
    data.supports
      .filter((support) => support.clientValidates && support.priority !== "excluded")
      .map((support) => supportName(m, support.id, true)),
  );
}

/** The Écrans card's line. */
export function screensCardLine(m: Messages, data: DesignOverview): string {
  if (data.screens.total === 0) return m["design.card.screensEmpty"]();
  const client = clientOf(m, data);
  const supports = validatedOn(m, data);
  return supports
    ? m["design.card.screensLine"]({ client, supports })
    : m["design.card.screensLineNoSupport"]({ client });
}

const EXCLUDED = {
  phone: "design.card.excludedPhone",
  desktop: "design.card.excludedDesktop",
  tablet: "design.card.excludedTablet",
} as const;

/**
 * The Supports card, as the Supports page's table says (KO-706): its headline ("Téléphone d’abord, puis ordinateur",
 * "… puis ordinateur et tablette" once the tablet comes next too) and its line (the supports left out of the version, then
 * where the client validates).
 */
export function supportsCard(m: Messages, data: DesignOverview): readonly [string, string] {
  const kept = data.supports.filter((support) => support.priority !== "excluded");
  const first = kept.find((support) => support.priority === "first") ?? kept[0];
  if (!first) return [m["design.card.supportsNone"](), m["design.card.supportsNoneLine"]()];
  const then = joined(
    m,
    kept.filter((support) => support !== first).map((support) => supportName(m, support.id, true)),
  );
  const headline = then
    ? m["design.card.supportsBoth"]({ first: supportName(m, first.id), second: then })
    : m["design.card.supportsOne"]({ first: supportName(m, first.id) });
  const version = data.version ?? "";
  const excluded = data.supports
    .filter((support) => support.priority === "excluded")
    .map((support) => m[EXCLUDED[support.id]]({ version }));
  const on = kept.filter((support) => support.clientValidates);
  const client = capitalized(clientOf(m, data));
  const validates =
    on.length === 0
      ? []
      : on.length === kept.length && kept.length === 2
        ? [m["design.card.validatesAll"]({ client })]
        : [m["design.card.validatesOne"]({ client, support: validatedOn(m, data) ?? "" })];
  return [headline, [...excluded, ...validates].join(" ")];
}

export interface HowLine {
  readonly id: HowStepId;
  readonly state: "done" | "now" | "todo";
  readonly label: string;
  readonly detail: string;
}

function systemDetail(m: Messages, data: DesignOverview, day: DayOf, client: string) {
  const system = data.system;
  if (!system) return m["design.how.systemNone"]();
  if (system.state === "validated") {
    const at = system.validated?.at;
    return m["design.how.systemValidated"]({ client, date: at ? day(at) : "" });
  }
  if (system.state === "accepted" && system.changeRequested) {
    return m["design.how.systemChange"]({ client });
  }
  if (system.state === "accepted" && system.sent) return m["design.how.systemSent"]({ client });
  return system.state === "accepted"
    ? m["design.how.systemAccepted"]({ client })
    : m["design.how.systemProposed"]();
}

function listDetail(m: Messages, data: DesignOverview, day: DayOf, client: string) {
  const list = data.list;
  const count = data.screens.total;
  if (!list) return m["design.how.listNone"]();
  if (list.state === "validated") {
    const at = list.validated?.at;
    return m["design.how.listValidated"]({ count, client, date: at ? day(at) : "" });
  }
  return list.state === "accepted"
    ? m["design.how.listAccepted"]({ count, client })
    : m["design.how.listProposed"]({ count });
}

/** The four steps of `Comment se fait le Design`, in words. */
export function howLines(m: Messages, data: DesignOverview, day: DayOf): HowLine[] {
  const client = clientOf(m, data);
  const { total, validated } = data.screens;
  const details: Record<HowStepId, readonly [string, string]> = {
    system: [m["design.how.system"](), systemDetail(m, data, day, client)],
    list: [m["design.how.list"](), listDetail(m, data, day, client)],
    screens: [
      m["design.how.screens"](),
      total === 0
        ? m["design.how.screensNone"]()
        : m["design.how.screensCount"]({ validated, total }),
    ],
    frozen: [
      m["design.how.frozen"](),
      data.frozenFor
        ? data.frozenAt
          ? m["design.how.frozenOn"]({ version: data.frozenFor, date: day(data.frozenAt) })
          : m["design.how.frozenFor"]({ version: data.frozenFor })
        : total === 0
          ? m["design.how.frozenWhenNone"]()
          : m["design.how.frozenWhen"]({ total }),
    ],
  };
  return howSteps({
    system: data.system?.state ?? null,
    list: data.list?.state ?? null,
    counts: data.screens,
    frozen: data.frozenFor !== null,
  }).map((step) => ({
    ...step,
    label: details[step.id][0],
    detail: details[step.id][1],
  }));
}

/**
 * Who drew the screen of the banner and on what (KO-810):
 * `Claude Code l’a dessiné sur le poste de Léa, sur téléphone et ordinateur. Relisez-le avant de l’envoyer à Marie.`
 * A local agent reads as its token's name before " · ", Koklo as
 * itself, a person who retouched it by her first name.
 */
export function drawnLine(
  m: Messages,
  drawn: NonNullable<DesignOverview["drawn"]>,
  client: string,
): string {
  const supports =
    joined(
      m,
      drawn.supports.map((id) => supportName(m, id, true)),
    ) ?? "";
  const who =
    drawn.drawnBy.kind === "koklo"
      ? m["design.drawn.koklo"]({ supports })
      : drawn.drawnBy.kind === "person"
        ? m["design.drawn.person"]({
            person: drawn.drawnBy.name.trim().split(/\s+/)[0] ?? "",
            supports,
          })
        : drawn.sentBy
          ? m["design.drawn.agent"]({
              agent: drawn.drawnBy.name.split(" · ")[0] ?? drawn.drawnBy.name,
              person: drawn.sentBy,
              supports,
            })
          : m["design.drawn.agentAlone"]({
              agent: drawn.drawnBy.name.split(" · ")[0] ?? drawn.drawnBy.name,
              supports,
            });
  return `${who} ${m["design.drawn.review"]({ client })}`;
}
