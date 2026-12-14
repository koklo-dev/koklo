import type { Conflict } from "@koklo/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api.ts";
import { useMessages } from "../lib/i18n.tsx";

const show = (value: unknown) =>
  value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value);

/** Les éléments modifiés à la fois dans Koklo et sur GitHub, champ par champ, avec le choix à faire. */
export function ConflictsApp({ projectId }: { projectId: string }) {
  const m = useMessages();
  const { data = [] } = useQuery(orpc.conflicts.list.queryOptions({ input: { projectId } }));
  if (data.length === 0) {
    return <p className="muted pad">{m["web.conflicts.none"]()}</p>;
  }
  return (
    <div className="pad stack">
      {data.map((conflict) => (
        <ConflictCard key={conflict.id} projectId={projectId} conflict={conflict} />
      ))}
    </div>
  );
}

function ConflictCard({ projectId, conflict }: { projectId: string; conflict: Conflict }) {
  const m = useMessages();
  const queryClient = useQueryClient();
  const resolve = useMutation(
    orpc.conflicts.resolve.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const fields = conflict.fields.includes("*") ? [m["web.conflicts.wholeItem"]()] : conflict.fields;
  return (
    <article className="card">
      <header className="row between">
        <strong>
          {conflict.key} · {String(conflict.ours?.titre ?? conflict.theirs?.titre ?? "")}
        </strong>
        <span className="muted">
          {m["web.conflicts.githubVersion"]({ sha: conflict.theirsSha.slice(0, 7) })}
        </span>
      </header>
      <table className="compare">
        <thead>
          <tr>
            <th>{m["web.conflicts.field"]()}</th>
            <th>{m["web.conflicts.inKoklo"]()}</th>
            <th>{m["web.conflicts.onGithub"]()}</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => (
            <tr key={field}>
              <td>{field}</td>
              <td>
                {conflict.ours === null ? m["web.conflicts.deleted"]() : show(conflict.ours[field])}
              </td>
              <td>
                {conflict.theirs === null
                  ? m["web.conflicts.deleted"]()
                  : show(conflict.theirs[field])}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row">
        <button
          type="button"
          className="button"
          disabled={resolve.isPending}
          onClick={() => resolve.mutate({ projectId, conflictId: conflict.id, choice: "ours" })}
        >
          {m["web.conflicts.keepKoklo"]()}
        </button>
        <button
          type="button"
          className="button button-quiet"
          disabled={resolve.isPending}
          onClick={() => resolve.mutate({ projectId, conflictId: conflict.id, choice: "theirs" })}
        >
          {m["web.conflicts.keepGithub"]()}
        </button>
      </div>
    </article>
  );
}
