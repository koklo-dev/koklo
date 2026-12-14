import { createTranslator, kitMessages } from "@koklo/kit";
import { type Crumb, Shell, type WindowsParams } from "@koklo/shell";
import { useMemo, useState } from "react";
import * as webMessages from "../generated/paraglide/messages/_index.js";
import { useLocale, useMessages } from "../lib/i18n.tsx";
import { demoModules } from "./shell-demo.ts";
import { useDemoLayers } from "./shell-page-layers.ts";
import "./shell-page.css";

const theme = () =>
  new URLSearchParams(window.location.search).get("theme") === "dark" ? "dark" : "light";

/**
 * /dev/shell, development only: the desktop fed by demo modules, to compare with the boards FinBureau*, FinBarres and
 * FinPleinEcran* (add `?theme=dark` for FinBureauSombre). Windows stay in this page's memory, not in the URL.
 */
export function ShellPage() {
  const locale = useLocale();
  const m = useMessages();
  const translate = useMemo(
    () => createTranslator([kitMessages, webMessages]).forLocale(locale),
    [locale],
  );
  const [windows, setWindows] = useState<WindowsParams>({});
  const layers = useDemoLayers(m, translate, theme());
  const breadcrumb: Crumb[] = [
    { id: "organization", label: m["web.devShell.crumb.organization"]() },
    { id: "project", label: m["web.devShell.crumb.project"]() },
  ];
  return (
    <Shell
      locale={locale}
      modules={demoModules}
      translate={translate}
      windows={windows}
      onWindowsChange={setWindows}
      personId="dev-shell"
      settingsApp="settings"
      breadcrumb={breadcrumb}
      theme={layers.theme}
      onThemeChange={layers.setTheme}
      notifications={layers.notifications}
      account={layers.account}
      search={layers.search}
      searchScope={m["web.devShell.crumb.project"]()}
      // Widget editing and the catalog come with their tickets; the demo offers them as the board does.
      desktopMenu={{ onEditWidgets: () => undefined, onAddApp: () => undefined }}
    />
  );
}
