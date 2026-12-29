import { Button, cx, Icon, Popover, useAnnounce, useFormat } from "@koklo/ui";
import { useEffect, useRef } from "react";
import { useIslandAnchor } from "../hooks/use-island-anchor.ts";
import { useShellInternals } from "../shell-context.tsx";
import { formatHour, formatWhen } from "../state/people.ts";
import type { ShellNotification, ShellNotifications } from "../types.ts";
import { KokloTile, ModuleTile } from "./module-tile.tsx";

/** How long a banner stays before it goes by itself. */
export const BANNER_DURATION = 6_000;

/** The app's tile with what happened on it; Koklo's tile when no app of the desktop sent it. */
function NotificationTile({ item, size }: { item: ShellNotification; size: number }) {
  const { m, catalog } = useShellInternals();
  const entry = catalog.find(item.app);
  const icon = item.icon ?? undefined;
  if (!entry) return <KokloTile size={size} letter={m["shell.brand.mark"]()} icon={icon} />;
  return (
    <ModuleTile
      color={entry.app.color ?? entry.module.color}
      icon={icon ?? entry.app.icon}
      size={size}
    />
  );
}

function NotificationRow({ item, onOpen }: { item: ShellNotification; onOpen(): void }) {
  const { m } = useShellInternals();
  const format = useFormat();
  return (
    <li>
      <button type="button" className="ko-shell-note" onClick={onOpen}>
        <NotificationTile item={item} size={32} />
        <span className="ko-shell-note__text">
          <span className={cx("ko-shell-note__title", item.unread && "is-unread")}>
            {item.title}
          </span>
          {item.detail ? <span className="ko-shell-note__detail">{item.detail}</span> : null}
        </span>
        <span className="ko-shell-note__meta">
          <time dateTime={item.createdAt}>{formatWhen(item.createdAt, format)}</time>
          {item.unread ? (
            <span
              role="img"
              aria-label={m["shell.notifications.unread"]()}
              className="ko-shell-note__dot"
            />
          ) : null}
        </span>
      </button>
    </li>
  );
}

export interface NotificationBellProps {
  notifications: ShellNotifications;
  doNotDisturb: boolean;
  doNotDisturbUntil?: string | null;
  open: boolean;
  onOpenChange(open: boolean): void;
}

/** The bell and its panel (FinNotifications): newest first, unread in bold with a dot, older ones in batches. */
export function NotificationBell({
  notifications,
  doNotDisturb,
  doNotDisturbUntil,
  open,
  onOpenChange,
}: NotificationBellProps) {
  const { m, layer, openApp } = useShellInternals();
  const format = useFormat();
  const { trigger, anchor } = useIslandAnchor();
  const { items, unread } = notifications;
  const openItem = (item: ShellNotification) => {
    onOpenChange(false);
    notifications.onRead(item);
    openApp(item.app, item.path ?? undefined);
  };
  return (
    <Popover
      label={m["shell.notifications.label"]()}
      open={open}
      onOpenChange={onOpenChange}
      container={layer}
      className="ko-shell-notes"
      anchor={anchor}
      trigger={
        <button
          ref={trigger}
          type="button"
          className="ko-shell-bell"
          aria-label={m["shell.notifications.button"]({ count: unread })}
        >
          <Icon name={doNotDisturb ? "notifications_paused" : "notifications"} />
          {unread > 0 && !open ? (
            <span aria-hidden="true" className="ko-shell-bell__count">
              {unread}
            </span>
          ) : null}
        </button>
      }
    >
      <div className="ko-shell-notes__head">
        <span className="ko-shell-notes__title">{m["shell.notifications.label"]()}</span>
        {unread > 0 ? (
          <button
            type="button"
            className="ko-shell-notes__mark"
            onClick={notifications.onMarkAllRead}
          >
            {m["shell.notifications.markAllRead"]()}
          </button>
        ) : null}
      </div>
      {doNotDisturb ? (
        <div className="ko-shell-notes__quiet">
          <Icon name="do_not_disturb_on" size={18} className="ko-shell-notes__quiet-icon" />
          <span>
            {doNotDisturbUntil
              ? m["shell.notifications.quietUntil"]({ time: formatHour(doNotDisturbUntil, format) })
              : m["shell.notifications.quiet"]()}
          </span>
        </div>
      ) : null}
      {items.length === 0 ? (
        <p className="ko-shell-notes__empty">{m["shell.notifications.empty"]()}</p>
      ) : (
        <ul className="ko-shell-notes__list">
          {items.map((item) => (
            <NotificationRow key={item.id} item={item} onOpen={() => openItem(item)} />
          ))}
        </ul>
      )}
      {notifications.hasMore && notifications.onLoadOlder ? (
        <button type="button" className="ko-shell-notes__older" onClick={notifications.onLoadOlder}>
          {m["shell.notifications.older"]()}
        </button>
      ) : null}
    </Popover>
  );
}

/**
 * The banner of a notification that just arrived (FinToast), at the top right; it goes by itself after a few
 * seconds. Never shown under Do not disturb: the bell still counts it.
 */
export function NotificationBanner({
  notifications,
  overWindow,
}: {
  notifications: ShellNotifications;
  /** An app is open: the banner goes under its title bar, clear of its lights (FinToast). */
  overWindow: boolean;
}) {
  const { m, openApp } = useShellInternals();
  const announce = useAnnounce();
  const item = notifications.arrived;
  const done = notifications.onArrivedDone;
  // Said through the shell's live region, on the page before the banner comes (KO-025).
  const said = useRef<string | null>(null);
  useEffect(() => {
    if (!item || said.current === item.id) return;
    said.current = item.id;
    announce([item.title, item.detail].filter(Boolean).join(". "));
  }, [item, announce]);
  // The timer belongs to the notification, not to a render: the host hands a new `item` object and a new `done` on each
  // of its renders (a refetch of the bell, a sync), which would otherwise start the few seconds again forever.
  const doneRef = useRef(done);
  doneRef.current = done;
  const itemId = item?.id;
  useEffect(() => {
    if (!itemId) return;
    const timer = setTimeout(() => doneRef.current?.(), BANNER_DURATION);
    return () => clearTimeout(timer);
  }, [itemId]);
  if (!item) return null;
  return (
    <div className={cx("ko-shell-banner", overWindow && "is-over-window")}>
      <NotificationTile item={item} size={36} />
      <span className="ko-shell-banner__text">
        <span className="ko-shell-banner__title">{item.title}</span>
        {item.detail ? <span className="ko-shell-banner__detail">{item.detail}</span> : null}
      </span>
      <Button
        size="sm"
        variant="primary"
        className="ko-shell-banner__open"
        onClick={() => {
          done?.();
          notifications.onRead(item);
          openApp(item.app, item.path ?? undefined);
        }}
      >
        {item.action ?? m["shell.banner.open"]()}
      </Button>
      <button
        type="button"
        className="ko-shell-banner__close"
        aria-label={m["shell.banner.close"]()}
        onClick={() => done?.()}
      >
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
