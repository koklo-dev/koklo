import type { AvailabilityStep } from "@koklo/kit";
import { Button } from "@koklo/ui";
import { useShellInternals } from "../shell-context.tsx";
import type { DesktopApp } from "../state/desktop-catalog.ts";
import { ModuleTile } from "./module-tile.tsx";

export interface ComingUpProps {
  entry: DesktopApp;
  step: AvailabilityStep;
}

/**
 * An app opened before its stage (KO-012, board FinIdeeAppAVenir): no padlock, it says what it will be for, what is
 * needed first, and opens the app that unlocks it.
 */
export function ComingUp({ entry, step }: ComingUpProps) {
  const { m, t, openApp, catalog } = useShellInternals();
  const purpose = entry.module.availableWhen?.purpose;
  const unlocking = step.unlockedBy ? catalog.find(step.unlockedBy) : undefined;
  return (
    <div className="ko-shell-coming-up">
      <ModuleTile
        color={entry.app.color ?? entry.module.color}
        icon={entry.app.icon}
        folder={entry.app.folder}
        size={68}
        iconSize={32}
      />
      <h2 className="ko-shell-coming-up__name">{t(entry.app.title)}</h2>
      {purpose ? <p className="ko-shell-coming-up__purpose">{t(purpose)}</p> : null}
      <p className="ko-shell-coming-up__need">{t(step.need)}</p>
      {unlocking && step.action ? (
        <Button
          variant="primary"
          className="ko-shell-coming-up__action"
          onClick={() => openApp(unlocking.key)}
        >
          {t(step.action)}
        </Button>
      ) : null}
      {step.unlockedBy ? (
        <p className="ko-shell-coming-up__browse">{m["shell.comingUp.browse"]()}</p>
      ) : null}
    </div>
  );
}
