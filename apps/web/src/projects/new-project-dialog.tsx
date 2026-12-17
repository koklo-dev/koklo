import type { Project, ProjectCreationStatus } from "@koklo/contract";
import { useShell } from "@koklo/shell";
import { Button, Icon, Modal, useAnnounce } from "@koklo/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { orpc } from "../lib/api.ts";
import { useErrorText, useMessages } from "../lib/i18n.tsx";
import { CreationSteps, describeStep, failureWord } from "./creation-steps.tsx";
import { NewProjectForm } from "./new-project-form.tsx";
import { serverProblemsOf } from "./server-problems.ts";
import { type NewProjectInput, useProjectServices } from "./services.ts";
import "./new-project.css";

export interface NewProjectDialogProps {
  /** `new`: the form; a project's id: the steps of its creation. Nothing: closed. */
  readonly target: string | undefined;
  readonly organization: { readonly name: string; readonly slug: string };
  /** The window changes what it shows (the URL keeps it, so a reload resumes the creation). */
  readonly onTarget: (target: string | undefined) => void;
  /** The open button: the project is ready, with or without the client the person named. */
  readonly onOpen: (project: { readonly id: string; readonly client: boolean }) => void;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * The window that makes a project (boards FinProjetNouveau, FinProjetCreation, FinProjetPret): the form, then the
 * steps the worker takes to create the repository and lay down the spec, then the open button. Closing it never
 * stops the creation: the worker goes on and the project appears on the desktop.
 */
export function NewProjectDialog({
  target,
  organization,
  onTarget,
  onOpen,
}: NewProjectDialogProps) {
  const open = target !== undefined;
  // The last target stays while the window closes, so its content does not flash empty.
  const shown = useRef<string | undefined>(target);
  if (target !== undefined) shown.current = target;
  const current = target ?? shown.current;
  return current === undefined ? null : (
    <DialogBody
      open={open}
      target={current}
      organization={organization}
      onTarget={onTarget}
      onOpen={onOpen}
    />
  );
}

function DialogBody({
  open,
  target,
  organization,
  onTarget,
  onOpen,
}: NewProjectDialogProps & { open: boolean; target: string }) {
  const m = useMessages();
  const { layer } = useShell();
  const services = useProjectServices();
  const queryClient = useQueryClient();
  const announce = useAnnounce();
  const errorText = useErrorText();
  const nameRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const creating = target === "new";
  const projectId = creating ? undefined : target;

  const github = useQuery({ queryKey: ["new-project-github"], queryFn: () => services.github() });
  const local = github.data?.mode === "local";
  const create = useMutation({
    mutationFn: (input: NewProjectInput) => services.create(input),
    onSuccess: async (project: Project) => {
      onTarget(project.id);
      await queryClient.invalidateQueries({ queryKey: orpc.projects.list.key() });
    },
  });
  const status = useQuery({
    queryKey: ["project-creation", projectId],
    queryFn: () => services.status(projectId as string),
    // A closed window asks nothing more: the worker goes on, the desktop shows the project when it is there.
    enabled: projectId !== undefined && open,
    // The worker takes a few seconds: ask again until it has finished or stopped on a failure.
    refetchInterval: (query) => (query.state.data?.state === "running" ? 1000 : false),
  });
  const retry = useMutation({
    mutationFn: () => services.retry(projectId as string),
    onSuccess: () => status.refetch(),
  });

  const problems = create.isError
    ? serverProblemsOf(
        create.error,
        {
          name: m["web.newProject.errorNameInvalid"](),
          idea: m["web.newProject.errorIdea"](),
          clientName: m["web.newProject.errorClientName"](),
          clientEmail: m["web.newProject.errorClientEmail"](),
          repository: m["web.newProject.errorRepository"](),
        },
        errorText,
      )
    : {};
  const placed = Object.keys(problems).length > 0;
  const data: ProjectCreationStatus | undefined = status.data;
  const state = data?.state;

  // Keyboard: the name when the form opens, then where the person acts next as the steps move.
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    const key = creating ? "form" : (state ?? "loading");
    if (previous.current === key) return;
    previous.current = key;
    if (key === "done") openRef.current?.focus();
    else if (key === "failed") retryRef.current?.focus();
    else if (key === "loading" || key === "running") titleRef.current?.focus();
  }, [creating, state]);

  // A screen reader hears each step finish, and why one stopped.
  const heard = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    if (!data) return;
    for (const step of data.steps) {
      if (heard.current.get(step.id) === step.state) continue;
      heard.current.set(step.id, step.state);
      const label = describeStep(m, data, step.id, organization.name, local).label;
      if (step.state === "done") announce(m["web.newProject.announceDone"]({ step: label }));
      if (step.state === "failed")
        announce(
          m["web.newProject.announceFailed"]({
            step: label,
            reason: failureWord(m, data.failure?.code ?? "unexpected", local),
          }),
        );
    }
  }, [data, announce, m, organization.name, local]);
  useEffect(() => {
    if (state === "done" && data) announce(m["web.newProject.announceReady"]({ name: data.name }));
  }, [state, data, announce, m]);

  const title = creating
    ? m["web.newProject.title"]()
    : state === "done" && data
      ? m["web.newProject.ready"]({ name: data.name })
      : state === "failed" && data
        ? m["web.newProject.failed"]({ name: data.name })
        : m["web.newProject.making"]();

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onTarget(undefined);
      }}
      title={title}
      subtitle={creating ? m["web.newProject.subtitle"]() : organization.name}
      glyph={state === "done" ? "check" : "add"}
      tone={state === "done" ? "done" : "default"}
      closeLabel={m["web.newProject.close"]()}
      lift={creating ? 350 : 230}
      container={layer}
      initialFocus={creating ? nameRef : titleRef}
      titleRef={titleRef}
      className="np-modal"
    >
      {creating ? (
        <NewProjectForm
          organizationSlug={organization.slug}
          github={github.data}
          pending={create.isPending}
          problems={problems}
          failure={create.isError && !placed ? m["web.newProject.errorFailed"]() : undefined}
          onSubmit={(input) => create.mutate(input)}
          onCancel={() => onTarget(undefined)}
          nameRef={nameRef}
        />
      ) : data ? (
        <>
          <CreationSteps
            status={data}
            organization={organization.name}
            local={local}
            retrying={retry.isPending}
            onRetry={() => retry.mutate()}
            retryRef={retryRef}
          />
          <div className="np-footer np-footer--steps">
            <span className="np-foot">
              {state === "done"
                ? data.client
                  ? m["web.newProject.footReady"]({ name: firstName(data.client.name) })
                  : m["web.newProject.footReadyAlone"]()
                : state === "failed"
                  ? m["web.newProject.footFailed"]()
                  : data.stalled
                    ? m["web.newProject.footStalled"]()
                    : m["web.newProject.footMaking"]()}
            </span>
            {state === "running" && data.stalled ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={retry.isPending}
                onClick={() => retry.mutate()}
              >
                {m["web.newProject.retry"]()}
              </Button>
            ) : null}
            {state === "done" ? (
              <Button
                ref={openRef}
                variant="primary"
                className="np-action np-action--primary"
                onClick={() => onOpen({ id: data.projectId, client: data.client !== null })}
              >
                {m["web.newProject.open"]()}
                <Icon name="arrow_forward" size={18} directional />
              </Button>
            ) : null}
          </div>
        </>
      ) : status.isError ? (
        <div className="np-footer np-footer--steps" role="alert">
          <span className="np-foot">{m["web.newProject.loadFailed"]()}</span>
          <Button variant="secondary" size="sm" onClick={() => void status.refetch()}>
            {m["web.newProject.retry"]()}
          </Button>
        </div>
      ) : null}
    </Modal>
  );
}
