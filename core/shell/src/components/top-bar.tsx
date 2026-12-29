import { cx, Icon, Menu, type MenuLine } from "@koklo/ui";
import type { ReactNode } from "react";
import type { BarHandlers } from "../hooks/use-bar-reveal.ts";
import { useShellInternals } from "../shell-context.tsx";
import type { Crumb, CrumbVersions } from "../types.ts";

export interface TopBarProps {
  shown: boolean;
  handlers: BarHandlers;
  breadcrumb: readonly Crumb[];
  /** The app of the window in front, last step of the breadcrumb. */
  appTitle: string | undefined;
  end: ReactNode;
  onHome(): void;
  /** Opens search ⌘K; no button without it. */
  onSearch?: () => void;
}

/**
 * The badge's menu of versions (KO-603, board FinParMenu): what it is for, one line per version (its number, a second
 * line, its state; the followed one checked), then the actions. A single version is listed without the sentence.
 */
function versionEntries(versions: CrumbVersions): MenuLine[] {
  const actions = versions.actions ?? [];
  return [
    ...(versions.intro && versions.items.length > 1
      ? [{ kind: "label" as const, id: "intro", label: versions.intro }]
      : []),
    {
      kind: "radio",
      id: "versions",
      label: versions.label,
      value: versions.followed,
      onValueChange: versions.onFollow,
      items: versions.items.map((item) => ({
        id: item.id,
        label: (
          <span className="ko-shell-version">
            <span className="ko-shell-version__texts">
              <span className="ko-shell-version__number">{item.label}</span>
              {item.detail ? <span className="ko-shell-version__detail">{item.detail}</span> : null}
            </span>
            {item.state ? <span className="ko-shell-version__state">{item.state}</span> : null}
          </span>
        ),
      })),
    },
    ...(actions.length > 0 ? [{ kind: "separator" as const, id: "actions" }] : []),
    ...actions.map((action) => ({
      id: action.id,
      label: action.label,
      icon: action.icon,
      onSelect: action.onSelect,
    })),
  ];
}

function CrumbStep({ crumb, current }: { crumb: Crumb; current: boolean }) {
  const { m } = useShellInternals();
  const className = cx("ko-shell-crumb", current ? "is-current" : crumb.strong && "is-strong");
  const versions = crumb.badge ? crumb.versions : undefined;
  if (versions || (crumb.options && crumb.options.length > 0)) {
    const entries: MenuLine[] = versions
      ? versionEntries(versions)
      : (crumb.options ?? []).map((option) => ({
          id: option.id,
          label: option.label,
          selected: option.selected,
          onSelect: option.onSelect,
        }));
    // A step that opens something and also switches (the project: its info, and the other projects) keeps the two
    // apart: the name opens, the arrow switches. The arrow ends the version badge as the boards draw it; without a
    // badge (the client side) it stands alone beside the name.
    if (crumb.onSelect) {
      const switchLabel = m["shell.topBar.switch"]({ name: crumb.label });
      return (
        <span className="ko-shell-crumb-split">
          <button
            type="button"
            className={className}
            aria-label={crumb.ariaLabel}
            data-crumb-strong={crumb.strong ? "" : undefined}
            onClick={crumb.onSelect}
          >
            {crumb.label}
          </button>
          <Menu
            trigger={
              crumb.badge ? (
                <button
                  type="button"
                  className={cx(
                    "ko-shell-crumb-badge ko-shell-crumb-badge--switch",
                    crumb.badgeTone && `ko-shell-crumb-badge--${crumb.badgeTone}`,
                  )}
                  // The visible text belongs to the name (WCAG 2.5.3): the version and stage, then what it does.
                  aria-label={`${crumb.badge}, ${versions ? m["shell.topBar.versions"]() : switchLabel}`}
                >
                  <Icon name="sell" size={16} />
                  {crumb.badge}
                  <Icon name="expand_more" size={18} />
                </button>
              ) : (
                <button
                  type="button"
                  className="ko-shell-crumb ko-shell-crumb--arrow"
                  aria-label={switchLabel}
                >
                  <Icon name="expand_more" size={18} />
                </button>
              )
            }
            entries={entries}
            {...(versions ? { className: "ko-shell-versions-menu" } : {})}
          />
        </span>
      );
    }
    return (
      <Menu
        trigger={
          <button type="button" className={className} aria-label={crumb.ariaLabel}>
            {crumb.label}
            <Icon name="expand_more" size={18} />
          </button>
        }
        entries={entries}
      />
    );
  }
  if (crumb.onSelect) {
    return (
      <button
        type="button"
        className={className}
        aria-label={crumb.ariaLabel}
        data-crumb-strong={crumb.strong ? "" : undefined}
        onClick={crumb.onSelect}
      >
        {crumb.label}
      </button>
    );
  }
  return (
    <span className={className} aria-current={current ? "location" : undefined}>
      {crumb.label}
    </span>
  );
}

/** The floating top bar: Koklo's mark, the breadcrumb from the organization to the project and app, then slots. */
export function TopBar(props: TopBarProps) {
  const { m } = useShellInternals();
  const steps: Crumb[] = [
    ...props.breadcrumb,
    ...(props.appTitle ? [{ id: "app", label: props.appTitle }] : []),
  ];
  return (
    <header
      data-state={props.shown ? "shown" : "hidden"}
      className={cx("ko-shell-bar", "ko-shell-top-bar", !props.shown && "is-hidden")}
      {...props.handlers}
    >
      <div className="ko-shell-island">
        <button
          type="button"
          className="ko-shell-mark"
          aria-label={m["shell.topBar.home"]()}
          title={m["shell.topBar.home"]()}
          onClick={props.onHome}
        >
          {m["shell.brand.mark"]()}
        </button>
        <nav aria-label={m["shell.topBar.breadcrumb"]()}>
          <ol className="ko-shell-crumbs">
            {steps.map((crumb, index) => (
              <li key={crumb.id} className="ko-shell-crumbs__step">
                {index > 0 ? (
                  <Icon
                    name="chevron_right"
                    size={16}
                    directional
                    className="ko-shell-crumbs__sep"
                  />
                ) : null}
                <CrumbStep crumb={crumb} current={index === steps.length - 1} />
                {crumb.badge && !(crumb.onSelect && (crumb.options?.length || crumb.versions)) ? (
                  <span
                    className={cx(
                      "ko-shell-crumb-badge",
                      crumb.badgeTone && `ko-shell-crumb-badge--${crumb.badgeTone}`,
                    )}
                  >
                    <Icon name="sell" size={16} />
                    {crumb.badge}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </nav>
        {props.onSearch ? (
          <>
            <span aria-hidden="true" className="ko-shell-top-bar__divider" />
            <button
              type="button"
              className="ko-shell-bar-button"
              aria-label={m["shell.search.open"]()}
              title={m["shell.search.open"]()}
              aria-keyshortcuts="Meta+K Control+K"
              onClick={props.onSearch}
            >
              <Icon name="search" />
            </button>
          </>
        ) : null}
      </div>
      <span className="ko-shell-top-bar__spacer" />
      {props.end ? <div className="ko-shell-island ko-shell-island--end">{props.end}</div> : null}
    </header>
  );
}
