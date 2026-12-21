import type { Project, SyncStatus } from "@koklo/contract";
import { bindMessages } from "@koklo/kit";
import { describeSync, shellMessages } from "@koklo/shell";
import { Button } from "@koklo/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { orpc } from "../lib/api.ts";
import { useLocale, useMessages } from "../lib/i18n.tsx";
import { useDesktop } from "../os/desktop-context.tsx";
import { Loaded, Page, useProject } from "./project-info-parts.tsx";
import { serverProblemsOf } from "./server-problems.ts";
import { useProjectServices } from "./services.ts";

/**
 * The overview page of Project info (KO-107): the project's name and sentence, which an Owner or an Admin can change,
 * its repository and where its sync with it stands. No board draws it yet (the rest of Project info waits for its
 * mockup): it follows the Personnes page's layout.
 */
export function OverviewPage({ projectId }: { projectId: string }) {
  const m = useMessages();
  const { canManage } = useDesktop();
  const project = useProject(projectId);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  // Closing the form hands the keyboard back to the button that opened it.
  const opener = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) opener.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  return (
    <Page
      title={m["web.projectInfo.overview.title"]()}
      action={
        canManage && project.data && !editing ? (
          <div className="pi-invite pi-invite--flush">
            <Button
              ref={opener}
              onClick={() => {
                setSaved(false);
                setEditing(true);
              }}
            >
              {m["web.projectInfo.overview.edit"]()}
            </Button>
          </div>
        ) : undefined
      }
    >
      <Loaded query={project}>
        {(data) => (
          <>
            {editing ? (
              <ProjectForm
                project={data}
                onDone={(changed) => {
                  setSaved(changed);
                  setEditing(false);
                }}
              />
            ) : (
              <ProjectFacts project={data} />
            )}
            <p className="pi-saved" role="status">
              {saved && !editing ? m["web.projectInfo.overview.saved"]() : ""}
            </p>
            <RepositorySection project={data} />
          </>
        )}
      </Loaded>
    </Page>
  );
}

function ProjectFacts({ project }: { project: Project }) {
  const m = useMessages();
  return (
    <>
      <section className="pi-section" aria-labelledby="pi-name">
        <h2 id="pi-name" className="pi-heading">
          {m["web.projectInfo.overview.name"]()}
        </h2>
        <p className="pi-text">{project.name}</p>
      </section>
      <section className="pi-section" aria-labelledby="pi-idea">
        <h2 id="pi-idea" className="pi-heading">
          {m["web.projectInfo.overview.idea"]()}
        </h2>
        <p className="pi-text">{project.description ?? m["web.projectInfo.overview.noIdea"]()}</p>
      </section>
    </>
  );
}

/** Name and sentence, checked again by the server: what it refuses is said under the field and the keyboard goes there. */
function ProjectForm({ project, onDone }: { project: Project; onDone(changed: boolean): void }) {
  const m = useMessages();
  const ids = useId();
  const services = useProjectServices();
  const queryClient = useQueryClient();
  const [name, setName] = useState(project.name);
  const [idea, setIdea] = useState(project.description ?? "");
  const [emptyName, setEmptyName] = useState(false);
  const [refused, setRefused] = useState<{ name?: string; idea?: string }>({});
  const nameField = useRef<HTMLInputElement>(null);
  const ideaField = useRef<HTMLTextAreaElement>(null);
  useEffect(() => nameField.current?.focus(), []);
  const nextDescription = idea.trim() === "" ? null : idea;
  const save = useMutation({
    // Only what changed is sent: the last writer wins on those fields and leaves the others as they are.
    mutationFn: () =>
      services.update({
        projectId: project.id,
        ...(name === project.name ? {} : { name }),
        ...(nextDescription === project.description ? {} : { description: nextDescription }),
      }),
    onSuccess: (updated) => {
      // This page shows the answer at once; the top bar and the organization's tiles read the list of projects, which
      // is asked again without making the person wait for it.
      queryClient.setQueryData(["project-info", project.id], updated);
      queryClient.setQueryData(orpc.projects.list.queryOptions().queryKey, (list) =>
        list?.map((item) => (item.id === updated.id ? updated : item)),
      );
      void queryClient.invalidateQueries({ queryKey: orpc.projects.list.key() });
      onDone(true);
    },
    onError: (error) => {
      const problems = serverProblemsOf(
        error,
        {
          name: m["web.projectInfo.overview.errorName"](),
          idea: m["web.projectInfo.overview.errorIdea"](),
          clientName: "",
          clientEmail: "",
          repository: "",
        },
        () => "",
      );
      setRefused({
        ...(problems.name ? { name: problems.name } : {}),
        ...(problems.idea ? { idea: problems.idea } : {}),
      });
      (problems.name ? nameField : problems.idea ? ideaField : undefined)?.current?.focus();
    },
  });
  const failed = save.isError && !refused.name && !refused.idea;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === "") {
      setEmptyName(true);
      nameField.current?.focus();
      return;
    }
    setEmptyName(false);
    setRefused({});
    if (name === project.name && nextDescription === project.description) {
      onDone(false);
      return;
    }
    save.mutate();
  };
  const nameError = emptyName ? m["web.projectInfo.overview.errorName"]() : refused.name;
  return (
    <form className="pi-form" onSubmit={submit} noValidate>
      <div className="pi-field">
        <label htmlFor={`${ids}-name`} className="pi-label">
          {m["web.projectInfo.overview.name"]()}
        </label>
        <input
          id={`${ids}-name`}
          ref={nameField}
          className="pi-input"
          value={name}
          maxLength={100}
          autoComplete="off"
          aria-required="true"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? `${ids}-name-error` : undefined}
          onChange={(event) => setName(event.target.value)}
        />
        {nameError ? (
          <span id={`${ids}-name-error`} className="pi-error-text" role="alert">
            {nameError}
          </span>
        ) : null}
      </div>
      <div className="pi-field">
        <label htmlFor={`${ids}-idea`} className="pi-label">
          {m["web.projectInfo.overview.idea"]()}
        </label>
        <textarea
          id={`${ids}-idea`}
          ref={ideaField}
          className="pi-input pi-textarea"
          rows={2}
          maxLength={500}
          value={idea}
          aria-invalid={refused.idea ? true : undefined}
          aria-describedby={refused.idea ? `${ids}-idea-error` : undefined}
          onChange={(event) => setIdea(event.target.value)}
        />
        {refused.idea ? (
          <span id={`${ids}-idea-error`} className="pi-error-text" role="alert">
            {refused.idea}
          </span>
        ) : null}
      </div>
      {failed ? (
        <p className="pi-error-text" role="alert">
          {m["web.projectInfo.overview.saveFailed"]()}
        </p>
      ) : null}
      <div className="pi-actions">
        <Button variant="primary" type="submit" disabled={save.isPending}>
          {m["web.projectInfo.overview.save"]()}
        </Button>
        <Button type="button" onClick={() => onDone(false)} disabled={save.isPending}>
          {m["web.projectInfo.overview.cancel"]()}
        </Button>
      </div>
    </form>
  );
}

/** Where the project's spec lives and how its sync with it stands (the same `sync.status` the top bar shows). */
function RepositorySection({ project }: { project: Project }) {
  const m = useMessages();
  const locale = useLocale();
  const sync = useQuery(orpc.sync.status.queryOptions({ input: { projectId: project.id } }));
  return (
    <section className="pi-section" aria-labelledby="pi-repository">
      <h2 id="pi-repository" className="pi-heading">
        {m["web.projectInfo.repository.title"]()}
      </h2>
      <p className="pi-text pi-mono">
        {m["web.projectInfo.repository.detail"]({
          repository: `${project.repoOwner ?? ""}/${project.repoName ?? ""}`,
          branch: project.branch ?? "",
        })}
      </p>
      {sync.data ? (
        <p className="pi-text pi-muted">{syncLine(sync.data, locale)}</p>
      ) : sync.isError ? (
        <p className="pi-text pi-muted">{m["web.projectInfo.overview.syncUnknown"]()}</p>
      ) : null}
    </section>
  );
}

const syncLine = (status: SyncStatus, locale: string) =>
  describeSync(status, Date.now(), bindMessages(shellMessages, locale)).label;
