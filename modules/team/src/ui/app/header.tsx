import { Button, Icon } from "@koklo/ui";
import type { ReactNode } from "react";
import type { Messages } from "./labels.ts";
import { HEAD, LEAD, TITLE } from "./styles.ts";

/**
 * The page's title and lead, and the call to invite on the pages that have one (`onInvite` is given only to someone who
 * manages the team).
 */
export function Header({
  title,
  lead,
  m,
  onInvite,
}: {
  title: ReactNode;
  lead: ReactNode;
  m: Messages;
  onInvite?: (() => void) | undefined;
}) {
  return (
    <header style={HEAD}>
      <div style={{ flex: 1, minInlineSize: 0 }}>
        {/* Focusable by code only: after a removal, focus lands here instead of on a row that is gone. */}
        <h1 style={TITLE} tabIndex={-1}>
          {title}
        </h1>
        <p style={LEAD}>{lead}</p>
      </div>
      {onInvite ? (
        <Button variant="primary" onClick={onInvite}>
          <Icon name="person_add" size={18} />
          {m["team.members.invite"]()}
        </Button>
      ) : null}
    </header>
  );
}
