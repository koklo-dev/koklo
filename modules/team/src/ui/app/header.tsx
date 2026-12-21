import { Button, Icon } from "@koklo/ui";
import { type ReactNode, useId } from "react";
import type { Messages } from "./labels.ts";
import { HEAD, LEAD, TITLE, VISUALLY_HIDDEN } from "./styles.ts";

/**
 * The page's title and lead, and the call to invite on the pages that have one. Inviting is KO-302's: until then the
 * button is there as on the boards, marked unavailable (`aria-disabled`, which keeps it reachable by keyboard) and
 * described by a note a screen reader reads.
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
  const note = useId();
  return (
    <header style={HEAD}>
      <div style={{ flex: 1, minInlineSize: 0 }}>
        {/* Focusable by code only: after a removal, focus lands here instead of on a row that is gone. */}
        <h1 style={TITLE} tabIndex={-1}>
          {title}
        </h1>
        <p style={LEAD}>{lead}</p>
      </div>
      {invite ? (
        <>
          <Button variant="primary" aria-disabled="true" aria-describedby={note}>
            <Icon name="person_add" size={18} />
            {m["team.members.invite"]()}
          </Button>
          <span id={note} style={VISUALLY_HIDDEN}>
            {m["team.members.inviteSoon"]()}
          </span>
        </>
      ) : null}
    </header>
  );
}
