import { Button, Icon } from "@koklo/ui";
import type { ReactNode } from "react";
import type { Messages } from "./labels.ts";
import { HEAD, LEAD, TITLE } from "./styles.ts";

/**
 * The page's title and lead, and the call to invite on the pages that have one. Inviting is KO-302's: until then the
 * buttons are there as on the boards and say so, which is why they are disabled for now.
 */
export function Header({
  title,
  lead,
  m,
  invite,
}: {
  title: ReactNode;
  lead: ReactNode;
  m: Messages;
  invite: boolean;
}) {
  return (
    <header style={HEAD}>
      <div style={{ flex: 1, minInlineSize: 0 }}>
        <h1 style={TITLE}>{title}</h1>
        <p style={LEAD}>{lead}</p>
      </div>
      {invite ? (
        <Button variant="primary" disabled title={m["team.members.inviteSoon"]()}>
          <Icon name="person_add" size={18} />
          {m["team.members.invite"]()}
        </Button>
      ) : null}
    </header>
  );
}
