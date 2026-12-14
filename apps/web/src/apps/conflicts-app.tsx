import type { Conflict } from "@koklo/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api.ts";

const show = (value: unknown) =>
  value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value);

/** Les éléments modifiés à la fois dans Koklo et sur GitHub, champ par champ, avec le choix à faire. */
export function ConflictsApp({ projectId }: { projectId: string }) {
  const { data = [] } = useQuery(orpc.conflicts.list.queryOptions({ input: { projectId } }));
  if (data.length === 0) {
    return <p className="muted pad">Aucun conflit. Koklo et GitHub sont d'accord.</p>;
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
  const queryClient = useQueryClient();
  const resolve = useMutation(
    orpc.conflicts.resolve.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const fields = conflict.fields.includes("*") ? ["(élément entier)"] : conflict.fields;
  return (
    <article className="card">
      <header className="row between">
        <strong>
          {conflict.key} · {String(conflict.ours?.titre ?? conflict.theirs?.titre ?? "")}
        </strong>
        <span className="muted">GitHub {conflict.theirsSha.slice(0, 7)}</span>
      </header>
      <table className="compare">
        <thead>
          <tr>
            <th>Champ</th>
            <th>Dans Koklo</th>
            <th>Sur GitHub</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => (
            <tr key={field}>
              <td>{field}</td>
              <td>{conflict.ours === null ? "Supprimé" : show(conflict.ours[field])}</td>
              <td>{conflict.theirs === null ? "Supprimé" : show(conflict.theirs[field])}</td>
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
          Garder Koklo
        </button>
        <button
          type="button"
          className="button button-quiet"
          disabled={resolve.isPending}
          onClick={() => resolve.mutate({ projectId, conflictId: conflict.id, choice: "theirs" })}
        >
          Garder GitHub
        </button>
      </div>
    </article>
  );
}
