import { SettingsApp } from "../../apps/settings-app.tsx";
import { useDesktop } from "../desktop-context.tsx";

export default function SettingsWindow() {
  const { me } = useDesktop();
  return <SettingsApp me={me} />;
}
