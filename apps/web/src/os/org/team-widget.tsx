import type { TeamPerson } from "@koklo/contract";
import { initialsOf, useShell } from "@koklo/shell";
import { Icon, Skeleton } from "@koklo/ui";
import { useLocale, useMessages, type WebMessages } from "../../lib/i18n.tsx";
import { useOrgData } from "./org-data.tsx";
import { OrgError } from "./org-error.tsx";
import "./org-widgets.css";

/** The faces' colours follow the order of arrival, the Owner's first (amber), as on the boards. */
const FACE_TONES = ["amber", "blue", "green", "pink", "teal", "orange"] as const;

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

function listOf(names: readonly string[], locale: string) {
  return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(names);
}

/** "Awa, Moussa, Karim et Léa. Côté client : Marie." and its variants, from the first names. */
function describe(
  m: WebMessages,
  locale: string,
  team: { count: number; people: readonly TeamPerson[]; clients: readonly TeamPerson[] },
) {
  const names = listOf(
    team.people.map((person) => firstName(person.name)),
    locale,
  );
  const more = team.count - team.people.length;
  const clients = listOf(
    team.clients.map((person) => firstName(person.name)),
    locale,
  );
  if (team.clients.length > 0) {
    return more > 0
      ? m["web.org.team.clientsMore"]({ names, more, clients })
      : m["web.org.team.clients"]({ names, clients });
  }
  return more > 0
    ? m["web.org.team.namesMore"]({ names, more })
    : m["web.org.team.names"]({ names });
}

/** "Équipe" (FinOrg, FinOrgPremierJour): the faces of the agency, how many they are, and a way to invite. */
export default function TeamWidget() {
  const m = useMessages();
  const locale = useLocale();
  const { openApp } = useShell();
  const { team, canManage, failures, welcome, selfId } = useOrgData();
  if (failures?.team) return <OrgError message="web.org.error.team" retry={failures.team.retry} />;
  if (!team) return <Skeleton width="60%" />;
  const alone = team.count <= 1;
  // Someone who just joined reads who she joins, not herself among them (FinArriveeLea).
  const others = welcome ? team.people.filter((person) => person.id !== selfId) : [];
  const joining = welcome && others.length > 0;
  return (
    <div className="org-widget">
      <ul className="org-faces" aria-label={m["web.org.team.title"]()}>
        {team.people.map((person, index) => (
          <li
            key={person.id}
            className="org-face"
            data-tone={FACE_TONES[index % FACE_TONES.length]}
          >
            <span aria-hidden="true">{initialsOf(person.name)}</span>
            <span className="ko-visually-hidden">{person.name}</span>
          </li>
        ))}
      </ul>
      <span className="org-spacer" />
      <span className="org-lead">
        {joining
          ? m["web.org.team.joining"]({
              names: listOf(
                others.map((person) => firstName(person.name)),
                locale,
              ),
            })
          : alone
            ? m["web.org.team.alone"]()
            : m["web.org.team.count"]({ count: team.count })}
      </span>
      <p className="org-sub">
        {joining
          ? m["web.org.team.joiningDetail"]({ count: team.count - 1 })
          : alone
            ? m["web.org.team.aloneDetail"]()
            : describe(m, locale, team)}
      </p>
      {canManage ? (
        <button type="button" className="org-invite" onClick={() => openApp("team")}>
          <Icon name="person_add" size={18} />
          {m["web.org.team.invite"]()}
        </button>
      ) : null}
    </div>
  );
}
