import { EmptyState, Icon } from "@koklo/ui";
import type { Messages } from "./labels.ts";

/** No invitation yet: why the list is empty and what fills it. */
export function EmptyInvitations({ m }: { m: Messages }) {
  return (
    <EmptyState
      visual={<Icon name="mail" size={28} />}
      title={m["team.invitations.emptyTitle"]()}
      description={m["team.invitations.emptyBody"]()}
    />
  );
}
