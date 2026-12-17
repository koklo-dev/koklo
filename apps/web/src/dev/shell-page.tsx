import { createTranslator, kitMessages } from "@koklo/kit";
import { type Crumb, Shell, type WindowsParams } from "@koklo/shell";
import { useMemo, useState } from "react";
import * as webMessages from "../generated/paraglide/messages/_index.js";
import { useLocale, useMessages } from "../lib/i18n.tsx";
import { OrgDataProvider } from "../os/org/org-data.tsx";
import {
  demoHappened,
  demoModules,
  demoOrganizationHappened,
  demoOrganizationModules,
} from "./shell-demo.ts";
import { demoOrgProjects, useDemoOrgData } from "./shell-demo-org.ts";
import { useDemoLayers } from "./shell-page-layers.ts";
import "./shell-page.css";

const query = () => new URLSearchParams(window.location.search);
const theme = () => (query().get("theme") === "dark" ? "dark" : "light");

/**
 * /dev/shell, development only: the desktop fed by demo modules, to compare with the boards FinBureau*, FinBarres and
 * FinPleinEcran* (add `?theme=dark` for FinBureauSombre, `?stage=idee` for a project whose idea is not published yet,
 * FinIdeeAppAVenir; `?view=org` shows the organization's desktop, boards FinOrg*, and `&day=first` its first day). Windows stay in this page's memory, not in the URL.
 */
export function ShellPage() {
  const locale = useLocale();
  const m = useMessages();
  const translate = useMemo(
    () => createTranslator([kitMessages, webMessages]).forLocale(locale),
    [locale],
  );
  const [windows, setWindows] = useState<WindowsParams>({});
  const org = query().get("view") === "org";
  const first = query().get("day") === "first";
  const happened = useMemo(
    () => (org ? demoOrganizationHappened : demoHappened(query().get("stage"))),
    [org],
  );
  const layers = useDemoLayers(m, translate, theme(), org);
  const failing = useMemo(() => new Set((query().get("fail") ?? "").split(",")), []);
  const orgData = useDemoOrgData(m, first, failing);
  const projects = useMemo(() => demoOrgProjects(m, first), [m, first]);
  const modules = useMemo(() => (org ? demoOrganizationModules(first) : demoModules), [org, first]);
  const breadcrumb: Crumb[] = [
    { id: "organization", label: m["web.devShell.crumb.organization"]() },
    ...(org ? [] : [{ id: "project", label: m["web.devShell.crumb.project"]() }]),
  ];
  return (
    <OrgDataProvider value={orgData}>
      <Shell
        locale={locale}
        modules={modules}
        translate={translate}
        happened={happened}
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
        searchScope={m[org ? "web.devShell.crumb.organization" : "web.devShell.crumb.project"]()}
        {...(org ? { projects } : {})}
        appStatus={layers.appStatus}
        // Widget editing and the catalog come with their tickets; the demo offers them as the board does.
        desktopMenu={{ onEditWidgets: () => undefined, onAddApp: () => undefined }}
      />
    </OrgDataProvider>
  );
}
