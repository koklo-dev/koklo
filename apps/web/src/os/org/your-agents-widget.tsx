import { useMessages } from "../../lib/i18n.tsx";
import "./org-widgets.css";

/**
 * "Vos agents" (FinArriveeLea): what someone who does not manage the organization sees where the owners see what Koklo
 * used. Her agents are plugged in by MCP and act with her rights; no number is shown until the desktop can read her
 * agents (a false zero would be worse than none).
 */
export default function YourAgentsWidget() {
  const m = useMessages();
  return (
    <div className="org-widget">
      <span className="org-spacer" />
      <span className="org-lead org-lead--spaced">{m["web.org.yourAgents.lead"]()}</span>
      <p className="org-sub">{m["web.org.yourAgents.sub"]()}</p>
    </div>
  );
}
