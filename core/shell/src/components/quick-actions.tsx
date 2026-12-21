import { Icon, Popover, Segmented, Switch, useFormat } from "@koklo/ui";
import type { CSSProperties, ReactNode } from "react";
import { useIslandAnchor } from "../hooks/use-island-anchor.ts";
import { useShellInternals } from "../shell-context.tsx";
import { avatarToneOf, formatHour, initialsOf } from "../state/people.ts";
import type { ShellAccount } from "../types.ts";

export type Appearance = "light" | "dark";

function Avatar({ account, size }: { account: ShellAccount; size: "sm" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className="ko-shell-avatar"
      data-size={size}
      data-tone={account.tone ?? avatarToneOf(account.name)}
    >
      {account.image ? <img src={account.image} alt="" /> : initialsOf(account.name)}
    </span>
  );
}

function Row(props: {
  icon: string;
  label: string;
  /** The shortcut shown on the right, and its keys for assistive technology. */
  shortcut?: { label: string; keys: string };
  onSelect(): void;
}) {
  return (
    <button
      type="button"
      className="ko-shell-quick__row"
      aria-keyshortcuts={props.shortcut?.keys}
      onClick={props.onSelect}
    >
      <Icon name={props.icon} className="ko-shell-quick__icon" />
      <span className="ko-shell-quick__label">{props.label}</span>
      {props.shortcut ? (
        <span aria-hidden="true" className="ko-shell-quick__hint">
          {props.shortcut.label}
        </span>
      ) : null}
    </button>
  );
}

function Block({ children, label }: { children: ReactNode; label?: string }) {
  if (!label) return <div className="ko-shell-quick__block">{children}</div>;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a titled block of buttons, not a form's fieldset.
    <div className="ko-shell-quick__block" role="group" aria-label={label}>
      <span aria-hidden="true" className="ko-shell-quick__block-title">
        {label}
      </span>
      {children}
    </div>
  );
}

export interface QuickActionsProps {
  account: ShellAccount;
  appearance: Appearance;
  onAppearanceChange?: (appearance: Appearance) => void;
  open: boolean;
  onOpenChange(open: boolean): void;
}

/**
 * The avatar and its quick actions (FinActionsRapides), in four blocks: who; Do not disturb and Appearance; the
 * organizations (the team's, and a client's when she has several); Settings ⌘, My agents and Sign out. A client gets My account and Sign out
 * (FinActionsRapidesMarie). Under Do not disturb, a moon sits on the avatar.
 */
export function QuickActions({
  account,
  appearance,
  onAppearanceChange,
  open,
  onOpenChange,
}: QuickActionsProps) {
  const { m, layer, openApp, settingsApp } = useShellInternals();
  const { trigger, anchor } = useIslandAnchor();
  const format = useFormat();
  const team = account.kind === "team";
  const run = (action: () => void) => () => {
    onOpenChange(false);
    action();
  };
  // The team's pick always shows; a client or a Viewer is offered the pick only when she belongs to more than one.
  const all = account.organizations ?? [];
  const organizations = team || all.length > 1 ? all : [];
  return (
    <Popover
      label={m["shell.account.label"]()}
      open={open}
      onOpenChange={onOpenChange}
      container={layer}
      className="ko-shell-quick"
      anchor={anchor}
      trigger={
        <button ref={trigger} type="button" className="ko-shell-avatar-button">
          {/* Named by hidden text, not aria-label: the initials drawn are a picture of the person, not a label to
              repeat in the name (axe label-content-name-mismatch, KO-025). */}
          <span className="ko-visually-hidden">
            {account.doNotDisturb
              ? m["shell.account.buttonQuiet"]({ name: account.name })
              : m["shell.account.button"]({ name: account.name })}
          </span>
          <Avatar account={account} size="sm" />
          {account.doNotDisturb ? (
            <span aria-hidden="true" className="ko-shell-avatar__moon">
              <Icon name="dark_mode" size={11} className="ko-shell-avatar__moon-icon" />
            </span>
          ) : null}
        </button>
      }
    >
      <div className="ko-shell-quick__who">
        <Avatar account={account} size="lg" />
        <span className="ko-shell-quick__identity">
          <span className="ko-shell-quick__name">{account.name}</span>
          <span className="ko-shell-quick__detail">{account.detail}</span>
        </span>
      </div>
      <Block>
        <Switch
          checked={account.doNotDisturb}
          onCheckedChange={account.onDoNotDisturbChange}
          aria-label={m["shell.account.dnd"]()}
          className="ko-shell-quick__switch"
        >
          <Icon name="do_not_disturb_on" className="ko-shell-quick__icon" />
          <span className="ko-shell-quick__text">
            <span className="ko-shell-quick__label">{m["shell.account.dnd"]()}</span>
            <span className="ko-shell-quick__hint">
              {!account.doNotDisturb
                ? m["shell.account.dndOff"]()
                : account.doNotDisturbUntil
                  ? m["shell.account.dndUntil"]({
                      time: formatHour(account.doNotDisturbUntil, format),
                    })
                  : m["shell.account.dndOn"]()}
            </span>
          </span>
        </Switch>
        <div className="ko-shell-quick__appearance">
          <Icon name="contrast" className="ko-shell-quick__icon" />
          <span className="ko-shell-quick__label">{m["shell.account.appearance"]()}</span>
          <Segmented
            label={m["shell.account.appearance"]()}
            value={appearance}
            onValueChange={(value) => onAppearanceChange?.(value === "dark" ? "dark" : "light")}
            options={[
              { value: "light", label: m["shell.account.light"]() },
              { value: "dark", label: m["shell.account.dark"]() },
            ]}
          />
        </div>
      </Block>
      {organizations.length > 0 ? (
        <Block label={m["shell.account.organization"]()}>
          {organizations.map((organization) => (
            <button
              key={organization.id}
              type="button"
              className="ko-shell-quick__row"
              aria-current={organization.current ? "true" : undefined}
              onClick={run(() => {
                if (!organization.current) account.onOrganization?.(organization.id);
              })}
            >
              <span
                aria-hidden="true"
                className="ko-shell-quick__org"
                style={
                  organization.color
                    ? ({ "--ko-shell-org": organization.color } as CSSProperties)
                    : undefined
                }
              >
                {initialsOf(organization.name).slice(0, 1)}
              </span>
              <span className="ko-shell-quick__text">
                <span className="ko-shell-quick__label">{organization.name}</span>
                {organization.detail ? (
                  <span className="ko-shell-quick__hint">{organization.detail}</span>
                ) : null}
              </span>
              {organization.current ? (
                <Icon name="check" className="ko-shell-quick__check" />
              ) : null}
            </button>
          ))}
        </Block>
      ) : null}
      <Block>
        {settingsApp ? (
          <Row
            icon="settings"
            label={team ? m["shell.account.settings"]() : m["shell.account.myAccount"]()}
            shortcut={
              team
                ? { label: m["shell.account.settingsKey"](), keys: "Meta+, Control+," }
                : undefined
            }
            onSelect={run(() => openApp(settingsApp))}
          />
        ) : null}
        {team && account.agents ? (
          <Row
            icon="smart_toy"
            label={m["shell.account.agents"]()}
            onSelect={run(() => {
              const { agents } = account;
              if (agents) openApp(agents.app, agents.path);
            })}
          />
        ) : null}
        {account.links?.map((link) => (
          <a key={link.href} href={link.href} className="ko-shell-quick__row">
            <Icon name={link.icon ?? "open_in_new"} className="ko-shell-quick__icon" />
            <span className="ko-shell-quick__label">{link.label}</span>
          </a>
        ))}
        <Row icon="logout" label={m["shell.account.signOut"]()} onSelect={run(account.onSignOut)} />
      </Block>
    </Popover>
  );
}
