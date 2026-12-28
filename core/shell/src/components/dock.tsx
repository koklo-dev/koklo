import { cx, Icon } from "@koklo/ui";
import type { ReactNode } from "react";
import type { BarHandlers } from "../hooks/use-bar-reveal.ts";
import { useShellInternals } from "../shell-context.tsx";
import type { DesktopApp } from "../state/desktop-catalog.ts";
import { KokloTile, ModuleTile } from "./module-tile.tsx";

export interface DockProps {
  shown: boolean;
  handlers: BarHandlers;
  /** Open windows, to mark their app with a dot. */
  open: readonly string[];
  /** Apps with an open window that the journey and Settings do not hold already. */
  others: readonly DesktopApp[];
  settings: DesktopApp | undefined;
  kokloOpen: boolean;
  onKoklo(): void;
  onDesktop(): void;
  onApp(key: string): void;
}

function DockButton(props: {
  label: string;
  open?: boolean;
  pressed?: boolean;
  onClick(): void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="ko-shell-dock__item"
      aria-label={props.label}
      aria-pressed={props.pressed}
      title={props.label}
      onClick={props.onClick}
    >
      {props.children}
      {props.open ? <span aria-hidden="true" className="ko-shell-dock__dot" /> : null}
    </button>
  );
}

const Separator = () => <span aria-hidden="true" className="ko-shell-dock__separator" />;

/** Fixed dock: Koklo and the desktop, the journey (or organization) apps in their order, then Settings. */
export function Dock(props: DockProps) {
  const { m, t, catalog } = useShellInternals();
  const appButton = (entry: DesktopApp) => (
    <DockButton
      key={entry.key}
      label={t(entry.app.title)}
      open={props.open.includes(entry.key)}
      onClick={() => props.onApp(entry.key)}
    >
      <ModuleTile
        color={entry.app.color ?? entry.module.color}
        icon={entry.app.icon}
        folder={entry.app.folder}
        size={48}
      />
    </DockButton>
  );
  // Settings is fixed at the end, even when its module places it on the organization's page.
  const middle = catalog.dock.filter((entry) => entry !== props.settings);
  return (
    <nav
      aria-label={m["shell.dock.label"]()}
      data-state={props.shown ? "shown" : "hidden"}
      className={cx("ko-shell-bar", "ko-shell-dock", !props.shown && "is-hidden")}
      {...props.handlers}
    >
      <DockButton label={m["shell.dock.koklo"]()} pressed={props.kokloOpen} onClick={props.onKoklo}>
        <KokloTile size={48} letter={m["shell.brand.mark"]()} />
      </DockButton>
      <DockButton label={m["shell.dock.desktop"]()} onClick={props.onDesktop}>
        <span aria-hidden="true" className="ko-shell-desktop-tile">
          <Icon name="home" size={24} />
        </span>
      </DockButton>
      {middle.length > 0 ? <Separator /> : null}
      {middle.map(appButton)}
      {props.others.length > 0 ? <Separator /> : null}
      {props.others.map(appButton)}
      {props.settings ? <Separator /> : null}
      {props.settings ? appButton(props.settings) : null}
    </nav>
  );
}
