import type { Entity } from "@koklo/contract";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { client, orpc } from "../lib/api.ts";

type Feature = {
  id: string;
  titre: string;
  statut: "brouillon" | "specifiee" | "implementee" | "adoptee";
  priorite: "must" | "should" | "could" | "wont";
  description: string;
  [key: string]: unknown;
};

const PRIORITIES = {
  must: "Indispensable",
  should: "Importante",
  could: "Souhaitable",
  wont: "Pas maintenant",
} as const;
const STATUSES = {
  brouillon: "Brouillon",
  specifiee: "Spécifiée",
  implementee: "Implémentée",
  adoptee: "Adoptée",
} as const;

/** App Fonctionnel : la liste des fonctionnalités et leur fiche. Chaque modification est enregistrée en base aussitôt. */
export function FeaturesApp({ projectId }: { projectId: string }) {
  const input = { projectId, kind: "feature" };
  const { data, isPending } = useQuery(orpc.spec.list.queryOptions({ input }));
  const [selected, setSelected] = useState<string | undefined>();
  const items = data?.items ?? [];
  const current = items.find((item) => item.key === selected) ?? items[0];

  return (
    <div className="split">
      <aside className="split-list">
        <NewFeature projectId={projectId} existing={items} onCreated={setSelected} />
        {isPending && <p className="muted pad">Chargement…</p>}
        {!isPending && items.length === 0 && (
          <p className="muted pad">Aucune fonctionnalité. Créez la première.</p>
        )}
        <ul className="list" aria-label="Fonctionnalités">
          {items.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                className={`list-row${item.key === current?.key ? " is-active" : ""}`}
                onClick={() => setSelected(item.key)}
              >
                <span className="list-key">{item.key}</span>
                <span className="list-title">{String(item.data.titre)}</span>
                {item.sync === "conflict" && <span className="badge badge-warn">Conflit</span>}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <div className="split-detail">
        {current ? <FeatureSheet key={current.key} projectId={projectId} entity={current} /> : null}
      </div>
    </div>
  );
}

function nextId(existing: readonly Entity[]): string {
  const max = existing.reduce(
    (highest, item) => Math.max(highest, Number(item.key.slice(2)) || 0),
    0,
  );
  return `F-${String(max + 1).padStart(3, "0")}`;
}

function NewFeature({
  projectId,
  existing,
  onCreated,
}: {
  projectId: string;
  existing: readonly Entity[];
  onCreated: (key: string) => void;
}) {
  const queryClient = useQueryClient();
  const create = useMutation(
    orpc.spec.create.mutationOptions({
      onSuccess: (result) => {
        onCreated(result.key);
        void queryClient.invalidateQueries({
          queryKey: orpc.spec.list.queryKey({ input: { projectId, kind: "feature" } }),
        });
      },
    }),
  );
  return (
    <div className="pad">
      <button
        type="button"
        className="button"
        disabled={create.isPending}
        onClick={() =>
          create.mutate({
            projectId,
            kind: "feature",
            data: {
              id: nextId(existing),
              titre: "Nouvelle fonctionnalité",
              statut: "brouillon",
              priorite: "should",
              description: "",
              criteres: [],
            },
          })
        }
      >
        Nouvelle fonctionnalité
      </button>
    </div>
  );
}

type Clash = { theirs: Feature | null; version: number; mine: Feature };

/**
 * Fiche d'une fonctionnalité. La saisie est envoyée 600 ms après la dernière frappe, avec la version affichée ; la
 * valeur est appliquée tout de suite dans la liste (mise à jour optimiste). Si quelqu'un d'autre a modifié la fiche
 * entretemps, l'écran le dit et laisse choisir.
 */
function FeatureSheet({ projectId, entity }: { projectId: string; entity: Entity }) {
  const queryClient = useQueryClient();
  const listKey = orpc.spec.list.queryKey({ input: { projectId, kind: "feature" } });
  const [draft, setDraft] = useState<Feature>(entity.data as Feature);
  const [version, setVersion] = useState(entity.version);
  const [dirty, setDirty] = useState(false);
  const [clash, setClash] = useState<Clash | undefined>();
  const [error, setError] = useState<string | undefined>();

  // Une modification venue d'ailleurs (autre fenêtre, collègue, GitHub) remplace la fiche si on n'est pas en train d'écrire.
  useEffect(() => {
    if (!dirty && entity.version !== version) {
      setDraft(entity.data as Feature);
      setVersion(entity.version);
    }
  }, [entity, dirty, version]);

  const save = useMemo(
    () => async (value: Feature, baseVersion: number) => {
      setError(undefined);
      queryClient.setQueryData(
        listKey,
        (old: { items: Entity[]; lastChangeId: number } | undefined) =>
          old
            ? {
                ...old,
                items: old.items.map((item) =>
                  item.key === value.id ? { ...item, data: value, sync: "pending" as const } : item,
                ),
              }
            : old,
      );
      try {
        const result = await client.spec.update({
          projectId,
          kind: "feature",
          key: value.id,
          baseVersion,
          data: value,
        });
        setVersion(result.version);
        setDirty(false);
      } catch (cause) {
        if (cause instanceof ORPCError && cause.code === "VERSION_CONFLICT") {
          const data = cause.data as { version: number; data: Feature | null };
          setClash({ theirs: data.data, version: data.version, mine: value });
        } else if (cause instanceof ORPCError) {
          setError(cause.message);
        } else {
          setError("Enregistrement impossible : le serveur ne répond pas.");
        }
        void queryClient.invalidateQueries({ queryKey: listKey });
      }
    },
    [projectId, queryClient, listKey],
  );

  useEffect(() => {
    if (!dirty || clash) return;
    const timer = setTimeout(() => void save(draft, version), 600);
    return () => clearTimeout(timer);
  }, [draft, dirty, clash, version, save]);

  const edit = (patch: Partial<Feature>) => {
    setDraft((value) => ({ ...value, ...patch }));
    setDirty(true);
  };

  return (
    <form className="sheet" onSubmit={(event) => event.preventDefault()}>
      <div className="sheet-head">
        <span className="list-key">{draft.id}</span>
        <span className="muted">
          {dirty
            ? "Modification…"
            : entity.sync === "pending"
              ? "Enregistré, pas encore sur GitHub"
              : "Enregistré"}
        </span>
      </div>
      {clash && (
        <div className="callout callout-warn" role="alert">
          <p>Cette fiche a été modifiée par quelqu'un d'autre pendant que vous écriviez.</p>
          <div className="row">
            <button
              type="button"
              className="button"
              onClick={() => {
                setClash(undefined);
                void save(clash.mine, clash.version);
              }}
            >
              Garder ma version
            </button>
            <button
              type="button"
              className="button button-quiet"
              onClick={() => {
                if (clash.theirs) setDraft(clash.theirs);
                setVersion(clash.version);
                setDirty(false);
                setClash(undefined);
              }}
            >
              Prendre la leur
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="callout callout-error" role="alert">
          {error}
        </p>
      )}
      <label className="field">
        <span>Titre</span>
        <input value={draft.titre} onChange={(event) => edit({ titre: event.target.value })} />
      </label>
      <div className="row">
        <label className="field">
          <span>Priorité</span>
          <select
            value={draft.priorite}
            onChange={(event) => edit({ priorite: event.target.value as Feature["priorite"] })}
          >
            {Object.entries(PRIORITIES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Statut</span>
          <select
            value={draft.statut}
            onChange={(event) => edit({ statut: event.target.value as Feature["statut"] })}
          >
            {Object.entries(STATUSES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span>Description</span>
        <textarea
          rows={8}
          value={draft.description}
          onChange={(event) => edit({ description: event.target.value })}
        />
      </label>
    </form>
  );
}
