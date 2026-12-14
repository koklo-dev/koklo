import type { Entity } from "@koklo/contract";
import { operationErrorOf } from "@koklo/contract/client";
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { client, orpc } from "../lib/api.ts";
import { useErrorText, useMessages, type WebMessageKey } from "../lib/i18n.tsx";

type Feature = {
  id: string;
  titre: string;
  statut: "brouillon" | "specifiee" | "implementee" | "adoptee";
  priorite: "must" | "should" | "could" | "wont";
  description: string;
  [key: string]: unknown;
};

/** Spec values (stored in the spec, in French) and the message that shows each one. */
const PRIORITIES: Record<Feature["priorite"], WebMessageKey> = {
  must: "web.features.priority.must",
  should: "web.features.priority.should",
  could: "web.features.priority.could",
  wont: "web.features.priority.wont",
};
const STATUSES: Record<Feature["statut"], WebMessageKey> = {
  brouillon: "web.features.status.draft",
  specifiee: "web.features.status.specified",
  implementee: "web.features.status.implemented",
  adoptee: "web.features.status.adopted",
};

/** App Fonctionnel : la liste des fonctionnalités et leur fiche. Chaque modification est enregistrée en base aussitôt. */
export function FeaturesApp({ projectId }: { projectId: string }) {
  const m = useMessages();
  const input = { projectId, kind: "feature" };
  const { data, isPending } = useQuery(orpc.functional.listEntities.queryOptions({ input }));
  const [selected, setSelected] = useState<string | undefined>();
  const items = data?.items ?? [];
  const current = items.find((item) => item.key === selected) ?? items[0];

  return (
    <div className="split">
      <aside className="split-list">
        <NewFeature projectId={projectId} existing={items} onCreated={setSelected} />
        {isPending && <p className="muted pad">{m["web.common.loading"]()}</p>}
        {!isPending && items.length === 0 && (
          <p className="muted pad">{m["web.features.empty"]()}</p>
        )}
        <ul className="list" aria-label={m["web.features.list"]()}>
          {items.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                className={`list-row${item.key === current?.key ? " is-active" : ""}`}
                onClick={() => setSelected(item.key)}
              >
                <span className="list-key">{item.key}</span>
                <span className="list-title">{String(item.data.titre)}</span>
                {item.sync === "conflict" && (
                  <span className="badge badge-warn">{m["web.features.conflict"]()}</span>
                )}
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
  const m = useMessages();
  const queryClient = useQueryClient();
  const create = useMutation(
    orpc.functional.createEntity.mutationOptions({
      onSuccess: (result) => {
        onCreated(result.key);
        void queryClient.invalidateQueries({
          queryKey: orpc.functional.listEntities.queryKey({
            input: { projectId, kind: "feature" },
          }),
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
              titre: m["web.features.defaultTitle"](),
              statut: "brouillon",
              priorite: "should",
              description: "",
              criteres: [],
            },
          })
        }
      >
        {m["web.features.new"]()}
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
  const m = useMessages();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const listKey = orpc.functional.listEntities.queryKey({ input: { projectId, kind: "feature" } });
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
        const result = await client.functional.updateEntity({
          projectId,
          kind: "feature",
          key: value.id,
          baseVersion,
          data: value,
        });
        setVersion(result.version);
        setDirty(false);
      } catch (cause) {
        if (operationErrorOf(cause)?.key === "kit.error.editedMeanwhile") {
          // Someone else saved meanwhile: the sheet shows their version next to ours.
          const fresh = await queryClient.fetchQuery({
            ...orpc.functional.listEntities.queryOptions({
              input: { projectId, kind: "feature" },
            }),
            staleTime: 0,
          });
          const theirs = fresh.items.find((item) => item.key === value.id);
          setClash({
            theirs: (theirs?.data as Feature | undefined) ?? null,
            version: theirs?.version ?? baseVersion,
            mine: value,
          });
          return;
        }
        if (cause instanceof ORPCError) {
          setError(errorText(cause));
        } else {
          setError(m["web.features.saveFailed"]());
        }
        void queryClient.invalidateQueries({ queryKey: listKey });
      }
    },
    [projectId, queryClient, listKey, m, errorText],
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
            ? m["web.features.editing"]()
            : entity.sync === "pending"
              ? m["web.features.savedNotOnGithub"]()
              : m["web.features.saved"]()}
        </span>
      </div>
      {clash && (
        <div className="callout callout-warn" role="alert">
          <p>{m["web.features.clash"]()}</p>
          <div className="row">
            <button
              type="button"
              className="button"
              onClick={() => {
                setClash(undefined);
                void save(clash.mine, clash.version);
              }}
            >
              {m["web.features.keepMine"]()}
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
              {m["web.features.takeTheirs"]()}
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
        <span>{m["web.features.titleLabel"]()}</span>
        <input value={draft.titre} onChange={(event) => edit({ titre: event.target.value })} />
      </label>
      <div className="row">
        <label className="field">
          <span>{m["web.features.priorityLabel"]()}</span>
          <select
            value={draft.priorite}
            onChange={(event) => edit({ priorite: event.target.value as Feature["priorite"] })}
          >
            {Object.entries(PRIORITIES).map(([value, label]) => (
              <option key={value} value={value}>
                {m[label]()}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{m["web.features.statusLabel"]()}</span>
          <select
            value={draft.statut}
            onChange={(event) => edit({ statut: event.target.value as Feature["statut"] })}
          >
            {Object.entries(STATUSES).map(([value, label]) => (
              <option key={value} value={value}>
                {m[label]()}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span>{m["web.features.descriptionLabel"]()}</span>
        <textarea
          rows={8}
          value={draft.description}
          onChange={(event) => edit({ description: event.target.value })}
        />
      </label>
    </form>
  );
}
