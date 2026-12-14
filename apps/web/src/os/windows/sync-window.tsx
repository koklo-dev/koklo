import { ConflictsApp } from "../../apps/conflicts-app.tsx";
import { useDesktop } from "../desktop-context.tsx";

export default function SyncWindow() {
  const { projectId } = useDesktop();
  return projectId ? <ConflictsApp projectId={projectId} /> : null;
}
