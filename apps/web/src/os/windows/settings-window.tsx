import type { AppWindowProps } from "@koklo/shell";
import { SettingsApp } from "../../apps/settings-app.tsx";
import { useDesktop } from "../desktop-context.tsx";

export default function SettingsWindow({ path }: AppWindowProps) {
  const { me } = useDesktop();
  return <SettingsApp me={me} path={path} />;
}
