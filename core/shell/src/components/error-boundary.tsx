import { newRequestId, requestIdOf, supportCode } from "@koklo/kit";
import { Button, ErrorState } from "@koklo/ui";
import { Component, type ErrorInfo, Fragment, type ReactNode } from "react";
import { isStaleChunkError } from "../lazy-component.ts";
import { useShellInternals } from "../shell-context.tsx";

interface BoundaryProps {
  /** What failed, for the log line: `window idea`, `widget tickets.sprint`. */
  where: string;
  /**
   * Shows the error state; `reload` mounts the content again. `stale`: a file of the build the page was opened with is
   * gone (a deployment since), so only a reload of the page can show the content.
   */
  fallback(failure: { code: string; stale: boolean; reload(): void }): ReactNode;
  /** Before the content mounts again: forget a failed lazy load, so it is tried again. */
  onReload?(): void;
  children: ReactNode;
}

interface BoundaryState {
  failure?: { code: string; stale: boolean };
  /** Bumped on reload: a new key mounts the content afresh. */
  mount: number;
}

/**
 * Stops an error thrown while an app's screen or a widget renders at its window or its slot (KO-028): the rest of the
 * desktop keeps working. The code shown is the failed request's correlation id when the error came from a request,
 * else a new id written to the console with the error, so a report leads to the log line.
 */
class Boundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { mount: 0 };

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return {
      failure: {
        code: supportCode(requestIdOf(error) ?? newRequestId()),
        stale: isStaleChunkError(error),
      },
    };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error(`[koklo] ${this.props.where} failed, code ${this.state.failure?.code}`, error, {
      componentStack: info.componentStack,
    });
  }

  reload = () => {
    this.props.onReload?.();
    this.setState(({ mount }) => ({ failure: undefined, mount: mount + 1 }));
  };

  override render(): ReactNode {
    const { failure, mount } = this.state;
    if (failure) {
      return this.props.fallback({ code: failure.code, stale: failure.stale, reload: this.reload });
    }
    return <Fragment key={mount}>{this.props.children}</Fragment>;
  }
}

/**
 * Loads the page again, for the new build: only what is not saved yet is lost, which is why the person presses it
 * rather than the page reloading by itself.
 */
function reloadPage(): void {
  window.location.reload();
}

/** A window's content, or the shared error state with "Recharger l'app" in its place (FinComposants). */
export function WindowBoundary(props: {
  app: string;
  title: string;
  onReload(): void;
  children: ReactNode;
}) {
  const { m } = useShellInternals();
  return (
    <Boundary
      where={`window ${props.app}`}
      onReload={props.onReload}
      fallback={({ code, stale, reload }) =>
        stale ? (
          <ErrorState
            layout="panel"
            title={m["shell.update.title"]()}
            description={m["shell.update.description"]({ app: props.title })}
            action={
              <Button variant="primary" onClick={reloadPage}>
                {m["shell.update.reload"]()}
              </Button>
            }
          />
        ) : (
          <ErrorState
            layout="panel"
            title={m["shell.error.title"]({ app: props.title })}
            description={m["shell.error.description"]()}
            code={m["shell.error.code"]({ code })}
            action={
              <Button variant="primary" onClick={reload}>
                {m["shell.error.reload"]()}
              </Button>
            }
          />
        )
      }
    >
      {props.children}
    </Boundary>
  );
}

/** A widget's content, or a short error state in its slot: one widget cannot break the others. */
export function WidgetBoundary(props: {
  widget: string;
  title: string;
  onReload(): void;
  children: ReactNode;
}) {
  const { m } = useShellInternals();
  return (
    <Boundary
      where={`widget ${props.widget}`}
      onReload={props.onReload}
      fallback={({ code, stale, reload }) =>
        stale ? (
          <ErrorState
            title={m["shell.update.title"]()}
            description={m["shell.update.widgetDescription"]()}
            action={
              <Button size="sm" variant="secondary" onClick={reloadPage}>
                {m["shell.update.reload"]()}
              </Button>
            }
          />
        ) : (
          <ErrorState
            title={m["shell.error.title"]({ app: props.title })}
            description={m["shell.error.widgetDescription"]()}
            code={m["shell.error.code"]({ code })}
            action={
              <Button size="sm" variant="secondary" onClick={reload}>
                {m["shell.error.reloadWidget"]()}
              </Button>
            }
          />
        )
      }
    >
      {props.children}
    </Boundary>
  );
}

/**
 * A part of a window's sidebar drawn by a module's component (`AppDefinition.sections`): when it fails, it is left out,
 * and the window's own entries and screen stay (the screen says the failure itself).
 */
export function SectionBoundary(props: { section: string; children: ReactNode }) {
  return (
    <Boundary where={`sidebar section ${props.section}`} fallback={() => null}>
      {props.children}
    </Boundary>
  );
}
