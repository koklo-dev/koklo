import { cx, Icon } from "@koklo/ui";
import { useShellInternals } from "../shell-context.tsx";
import { avatarToneOf, initialsOf } from "../state/people.ts";
import type { ShellAppStatus, ShellClientDesktop, ShellWaitingItem } from "../types.ts";
import { DesktopMenu } from "./desktop-menu.tsx";
import { AppGrid } from "./desktop-pages.tsx";

/** The six steps of the project as a bar: the ones behind her in green, the one she is at in ink, the others to come. */
function Journey({ journey }: { journey: ShellClientDesktop["journey"] }) {
  const { m } = useShellInternals();
  return (
    <ol aria-label={journey.label} className="ko-shell-journey">
      {journey.steps.map((step, index) => {
        const state = index < journey.current ? "done" : index === journey.current ? "now" : "next";
        return (
          <li
            key={step.id}
            aria-current={state === "now" ? "step" : undefined}
            data-state={state}
            className="ko-shell-journey__step"
          >
            <span aria-hidden="true" className="ko-shell-journey__bar" />
            <span className="ko-shell-journey__label">
              <Icon
                name={
                  state === "done"
                    ? "check_circle"
                    : state === "now"
                      ? "radio_button_checked"
                      : "radio_button_unchecked"
                }
                size={16}
                className="ko-shell-journey__icon"
              />
              {step.label}
              {state === "now" ? null : (
                <span className="ko-visually-hidden">
                  {state === "done" ? m["shell.journey.done"]() : m["shell.journey.next"]()}
                </span>
              )}
            </span>
            <span className="ko-shell-journey__meta">{step.meta ?? ""}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Contact({ contact }: { contact: NonNullable<ShellClientDesktop["contact"]> }) {
  return (
    <div className="ko-shell-contact">
      <span
        aria-hidden="true"
        className="ko-shell-avatar"
        data-tone={contact.tone ?? avatarToneOf(contact.name)}
        data-size="md"
      >
        {initialsOf(contact.name)}
      </span>
      <span className="ko-shell-contact__text">
        <span className="ko-shell-contact__name">{contact.name}</span>
        <span className="ko-shell-contact__detail">{contact.detail}</span>
      </span>
    </div>
  );
}

function WaitingTile({
  item,
  color,
  icon,
}: {
  item: ShellWaitingItem;
  color: string | undefined;
  icon: string | undefined;
}) {
  return (
    <span
      aria-hidden="true"
      className="ko-app-tile ko-shell-tile ko-shell-waiting__tile"
      style={{ "--ko-tile-to": color } as never}
    >
      <Icon name={item.icon ?? icon ?? "chevron_right"} size={18} />
    </span>
  );
}

function WaitingText({ item }: { item: ShellWaitingItem }) {
  return (
    <span className="ko-shell-waiting__text">
      <span className="ko-shell-waiting__title">{item.title}</span>
      {item.detail ? <span className="ko-shell-waiting__detail">{item.detail}</span> : null}
    </span>
  );
}

function Waiting({ waiting }: { waiting: ShellClientDesktop["waiting"] }) {
  const { openApp, catalog } = useShellInternals();
  const { items } = waiting;
  return (
    <section aria-label={waiting.title} className="ko-shell-card ko-shell-card--waiting">
      <h2 className="ko-shell-card__kicker">
        <Icon name="front_hand" size={18} />
        <span className="ko-shell-card__kicker-text">{waiting.title}</span>
        {items.length > 0 ? <span className="ko-shell-card__count">{items.length}</span> : null}
      </h2>
      {items.length > 0 ? (
        <ul className="ko-shell-waiting">
          {items.map((item) => {
            const entry = catalog.find(item.app);
            return (
              <li key={item.id}>
                {item.disabled ? (
                  // Said but not yet possible (KO-1012): read, not pressed.
                  <div
                    className="ko-shell-waiting__item ko-shell-waiting__item--disabled"
                    aria-disabled="true"
                  >
                    <WaitingTile item={item} color={entry?.module.color} icon={entry?.app.icon} />
                    <WaitingText item={item} />
                  </div>
                ) : (
                  <button
                    type="button"
                    className="ko-shell-waiting__item"
                    onClick={() => openApp(item.app, item.path)}
                  >
                    <WaitingTile item={item} color={entry?.module.color} icon={entry?.app.icon} />
                    <WaitingText item={item} />
                    {item.action ? (
                      <span className="ko-shell-waiting__action">{item.action}</span>
                    ) : (
                      <Icon
                        name="chevron_right"
                        directional
                        className="ko-shell-waiting__chevron"
                      />
                    )}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="ko-shell-card__empty">
          <span className="ko-shell-card__empty-title">{waiting.emptyTitle}</span>
          <span className="ko-shell-card__empty-text">{waiting.emptyText}</span>
        </div>
      )}
    </section>
  );
}

/**
 * A client's desktop (KO-306): one page, no dots. Her project and where it stands (the bar of six steps), what waits for
 * her, a card beside it, and her apps. No team dock, version or sprint: the host gives only her words.
 */
export function ClientDesktopView(props: {
  desktop: ShellClientDesktop;
  status: Readonly<Record<string, ShellAppStatus>> | undefined;
  covered: boolean;
}) {
  const { m, catalog } = useShellInternals();
  const { desktop } = props;
  return (
    <DesktopMenu client actions={undefined}>
      <main
        aria-label={m["shell.desktop.label"]()}
        className={cx("ko-shell-desktop", props.covered && "is-covered")}
        inert={props.covered}
        tabIndex={-1}
      >
        <div className="ko-shell-page ko-shell-client">
          <section aria-label={desktop.label} className="ko-shell-card ko-shell-hero">
            <div className="ko-shell-hero__head">
              <div className="ko-shell-hero__text">
                <h1 className="ko-shell-hero__title">{desktop.greeting}</h1>
                <p className="ko-shell-hero__lead">{desktop.lead}</p>
              </div>
              {desktop.contact ? <Contact contact={desktop.contact} /> : null}
            </div>
            <Journey journey={desktop.journey} />
          </section>
          <div className="ko-shell-client__row">
            <Waiting waiting={desktop.waiting} />
            {desktop.aside ? (
              <section aria-label={desktop.aside.kicker} className="ko-shell-card ko-shell-aside">
                <h2 className="ko-shell-card__kicker">
                  <Icon name={desktop.aside.icon} size={18} />
                  <span className="ko-shell-card__kicker-text">{desktop.aside.kicker}</span>
                </h2>
                {desktop.aside.figure ? (
                  <p className="ko-shell-aside__figure">{desktop.aside.figure}</p>
                ) : null}
                <span className="ko-shell-aside__spacer" />
                <p className="ko-shell-aside__title">{desktop.aside.title}</p>
                <p className="ko-shell-aside__text">{desktop.aside.text}</p>
              </section>
            ) : null}
          </div>
          <AppGrid apps={catalog.journey} status={props.status} />
        </div>
      </main>
    </DesktopMenu>
  );
}
