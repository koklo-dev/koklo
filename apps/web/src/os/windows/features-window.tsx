import { FeaturesApp } from "../../apps/features-app.tsx";
import { useDesktop } from "../desktop-context.tsx";

export default function FeaturesWindow() {
  const { projectId } = useDesktop();
  return projectId ? <FeaturesApp projectId={projectId} /> : null;
}
