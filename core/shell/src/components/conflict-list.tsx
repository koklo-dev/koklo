import { Button, EmptyState } from "@koklo/ui";
import { useShellInternals } from "../shell-context.tsx";
import type { ShellConflict } from "../types.ts";

const show = (value: unknown) =>
  value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value);

export interface ConflictListProps {
  readonly conflicts: readonly ShellConflict[];
  /** Keeps Koklo's value (`ours`) or git's (`theirs`); the host calls `conflicts.resolve`. */
  onResolve(conflict: ShellConflict, choice: "ours" | "theirs"): void;
  /** A choice is being saved: the buttons wait. */
  readonly resolving?: boolean;
  /**
   * Words for a conflict that is not Koklo against git (two people saving one text): the two columns, the two buttons
   * and the field names. Whatever is left out keeps the sync conflicts' words.
   */
  readonly labels?: ConflictLabels;
}

export interface ConflictLabels {
  readonly ours?: string;
  readonly theirs?: string;
  readonly keepOurs?: string;
  readonly keepTheirs?: string;
  /** The header of the column that names the fields. */
  readonly field?: string;
  /** The label of each field, by field name. */
  readonly fields?: Readonly<Record<string, string>>;
}

/**
 * The items changed both in Koklo and in git, field by field, with the choice to make (KO-019). The host gives the
 * open project's conflicts and saves the choice; the window that shows this list is the host's.
 */
export function ConflictList({
  conflicts,
  onResolve,
  resolving = false,
  labels = {},
}: ConflictListProps) {
  const { m } = useShellInternals();
  if (conflicts.length === 0) {
    return <EmptyState title={m["shell.conflicts.none"]()} />;
  }
  return (
    <div className="ko-shell-conflicts">
      {conflicts.map((conflict) => (
        <ConflictCard
          key={conflict.id}
          conflict={conflict}
          resolving={resolving}
          labels={labels}
          onResolve={(choice) => onResolve(conflict, choice)}
        />
      ))}
    </div>
  );
}

function ConflictCard({
  conflict,
  resolving,
  labels,
  onResolve,
}: {
  conflict: ShellConflict;
  resolving: boolean;
  labels: ConflictLabels;
  onResolve(choice: "ours" | "theirs"): void;
}) {
  const { m } = useShellInternals();
  const fields = conflict.fields.includes("*")
    ? [m["shell.conflicts.wholeItem"]()]
    : conflict.fields;
  const cellOf = (side: ShellConflict["ours"], field: string) =>
    side === null ? m["shell.conflicts.deleted"]() : show(side[field]);
  return (
    <article className="ko-shell-conflict" aria-label={conflict.key}>
      <header className="ko-shell-conflict__head">
        <strong>{conflict.title ? `${conflict.key} · ${conflict.title}` : conflict.key}</strong>
        {conflict.theirsSha ? (
          <span className="ko-shell-conflict__sha">
            {m["shell.conflicts.githubVersion"]({ sha: conflict.theirsSha.slice(0, 7) })}
          </span>
        ) : null}
      </header>
      <table className="ko-shell-conflict__fields">
        <thead>
          <tr>
            <th scope="col">{labels.field ?? m["shell.conflicts.field"]()}</th>
            <th scope="col">{labels.ours ?? m["shell.conflicts.inKoklo"]()}</th>
            <th scope="col">{labels.theirs ?? m["shell.conflicts.onGithub"]()}</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => (
            <tr key={field}>
              <th scope="row">{labels.fields?.[field] ?? field}</th>
              <td>{cellOf(conflict.ours, field)}</td>
              <td>{cellOf(conflict.theirs, field)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ko-shell-conflict__actions">
        <Button variant="primary" size="sm" disabled={resolving} onClick={() => onResolve("ours")}>
          {labels.keepOurs ?? m["shell.conflicts.keepKoklo"]()}
        </Button>
        <Button size="sm" disabled={resolving} onClick={() => onResolve("theirs")}>
          {labels.keepTheirs ?? m["shell.conflicts.keepGithub"]()}
        </Button>
      </div>
    </article>
  );
}
