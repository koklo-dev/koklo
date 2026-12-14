import { ProjectSetupApp } from "../../apps/project-setup-app.tsx";
import { useDesktop } from "../desktop-context.tsx";

export default function NewProjectWindow() {
  const { canManage, openProject } = useDesktop();
  return <ProjectSetupApp canManage={canManage} onCreated={openProject} />;
}
