import type { Messages } from "./acceptance-screen.tsx";
import { H1, HEAD, LEAD } from "./styles.ts";

/** The campaign Koklo proposes for the built version (KO-1002): its heading until the proposal is built. */
export function ProposalPage({
  version,
  m,
}: {
  version: string;
  canManage: boolean;
  onOpened(): void;
  m: Messages;
}) {
  return (
    <header style={HEAD}>
      <h1 style={H1}>{m["acceptance.proposal.title"]({ version })}</h1>
      <p style={LEAD}>{m["acceptance.proposal.lead"]({ version })}</p>
    </header>
  );
}
