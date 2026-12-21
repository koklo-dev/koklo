import type { ProjectClient, ProjectPeople } from "@koklo/contract";
import { operationErrorOf } from "@koklo/contract/client";
import type { AppWindowProps } from "@koklo/shell";
import { initialsOf, useShell } from "@koklo/shell";
import { Button, ConfirmDialog, EmptyState, Icon, useAnnounce, useFormat } from "@koklo/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useErrorText, useMessages, type WebMessages } from "../lib/i18n.tsx";
import { useDesktop } from "../os/desktop-context.tsx";
import { InviteClientDialog } from "./invite-client-dialog.tsx";
import { Loaded, Page, useProject } from "./project-info-parts.tsx";
import { OverviewPage } from "./project-overview.tsx";
import { useProjectServices } from "./services.ts";
import "./project-info.css";

const TONES = ["amber", "blue", "green", "pink", "teal", "orange"] as const;

const ROLE_WORDS = {
  owner: "web.projectInfo.role.owner",
  admin: "web.projectInfo.role.admin",
  dev: "web.projectInfo.role.dev",
  designer: "web.projectInfo.role.designer",
  client: "web.projectInfo.role.client",
  business: "web.projectInfo.role.business",
} as const;

const CLIENT_ROLE_WORDS = {
  client: "web.projectInfo.people.roleClient",
  business: "web.projectInfo.people.roleViewer",
} as const;

/**
 * Project info (boards FinProjetSansClient, FinProjetPersonnes, FinProjetInviterClient, FinProjetSombre): the project in
 * brief, the people on it and the invitation of a client, its repository. One window, three pages; the left bar of the
 * module says which.
 */
export default function ProjectInfoWindow({ path }: AppWindowProps) {
  const { projectId } = useDesktop();
  if (!projectId) return null;
  if (path.startsWith("/people")) return <PeoplePage projectId={projectId} />;
  if (path.startsWith("/repository")) return <RepositoryPage projectId={projectId} />;
  return <OverviewPage projectId={projectId} />;
}

function RepositoryPage({ projectId }: { projectId: string }) {
  const m = useMessages();
  const project = useProject(projectId);
  return (
    <Page title={m["web.projectInfo.repository.title"]()}>
      <Loaded query={project}>
        {(data) => (
          <p className="pi-text pi-mono">
            {m["web.projectInfo.repository.detail"]({
              repository: `${data.repoOwner ?? ""}/${data.repoName ?? ""}`,
              branch: data.branch ?? "",
            })}
          </p>
        )}
      </Loaded>
    </Page>
  );
}

function PeoplePage({ projectId }: { projectId: string }) {
  const m = useMessages();
  const services = useProjectServices();
  const queryClient = useQueryClient();
  const project = useProject(projectId);
  const [inviting, setInviting] = useState(false);
  // A client named at creation who was not invited yet: the window opens with her name and address.
  const [noted, setNoted] = useState<ProjectClient | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  // Where the keyboard goes once the "to invite" row she acted on has been replaced by the invitation's row.
  const [focusAfter, setFocusAfter] = useState<{ invitationId: string | null } | undefined>();
  const people = useQuery({
    queryKey: ["project-people", projectId],
    queryFn: () => services.people(projectId),
  });
  useEffect(() => {
    if (!focusAfter || !people.data) return;
    const resend = focusAfter.invitationId
      ? document.getElementById(resendButtonId(focusAfter.invitationId))
      : null;
    (resend ?? heading.current)?.focus();
    setFocusAfter(undefined);
  }, [focusAfter, people.data]);
  const open = (client?: ProjectClient) => {
    setNoted(client);
    setInviting(true);
  };
  return (
    <Page
      title={m["web.projectInfo.people.title"]()}
      subtitle={m["web.projectInfo.people.subtitle"]()}
      titleRef={heading}
      action={
        <div className="pi-invite">
          <Button variant="primary" onClick={() => open()}>
            <Icon name="person_add" size={18} />
            {m["web.projectInfo.people.invite"]()}
          </Button>
        </div>
      }
    >
      <Loaded query={people} width="60%">
        {(data) => (
          <PeopleLists
            data={data}
            onInvite={open}
            projectId={projectId}
            onGone={() => heading.current?.focus()}
          />
        )}
      </Loaded>
      <InviteClientDialog
        open={inviting}
        onOpenChange={setInviting}
        projectId={projectId}
        projectName={project.data?.name ?? ""}
        noted={noted}
        onSent={(sent) => {
          void queryClient.invalidateQueries({ queryKey: ["project-creation", projectId] });
          const fromNoted = noted !== undefined;
          void queryClient
            .invalidateQueries({ queryKey: ["project-people", projectId] })
            .then(() => {
              // The "to invite" line she came from is gone: the keyboard follows to the new line's button.
              if (fromNoted) setFocusAfter({ invitationId: sent.invitationId });
            });
        }}
      />
    </Page>
  );
}

function PeopleLists({
  data,
  projectId,
  onInvite,
  onGone,
}: {
  data: ProjectPeople;
  projectId: string;
  onInvite: (client: ProjectClient) => void;
  /** A line disappeared (invitation canceled, client removed): the keyboard goes to the heading. */
  onGone: () => void;
}) {
  const m = useMessages();
  return (
    <>
      <section className="pi-section" aria-labelledby="pi-client">
        <h2 id="pi-client" className="pi-heading">
          {m["web.projectInfo.people.clientSide"]()}
        </h2>
        {data.clients.length === 0 ? (
          <div className="pi-empty">
            <Icon name="storefront" size={22} className="pi-empty__icon" />
            <p>
              <strong>{m["web.projectInfo.people.noClient"]()}</strong>{" "}
              <span className="pi-muted">{m["web.projectInfo.people.noClientHint"]()}</span>
            </p>
          </div>
        ) : (
          <ul className="pi-list">
            {data.clients.map((client) => (
              <li key={client.email} className="pi-client">
                <Face name={client.name} tone="teal" large />
                <div className="pi-client__text">
                  <span>
                    <strong>{client.name}</strong>
                    <span className="pi-muted">
                      {" "}
                      · {m[CLIENT_ROLE_WORDS[client.role ?? "client"]]()}
                    </span>
                  </span>
                  <span className="pi-muted pi-small">
                    {client.company
                      ? m["web.projectInfo.people.clientLine"]({
                          email: client.email,
                          company: client.company,
                        })
                      : client.email}
                  </span>
                </div>
                <ClientState
                  client={client}
                  projectId={projectId}
                  onInvite={onInvite}
                  onGone={onGone}
                  m={m}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="pi-section" aria-labelledby="pi-agency">
        <h2 id="pi-agency" className="pi-heading">
          {m["web.projectInfo.people.agency"]()}{" "}
          <span className="pi-muted pi-heading__hint">
            {m["web.projectInfo.people.agencyHint"]()}
          </span>
        </h2>
        {data.agency.length === 0 ? (
          <EmptyState title={m["web.projectInfo.people.agency"]()} />
        ) : (
          <ul className="pi-list">
            {data.agency.map((person, index) => (
              <li key={person.id} className="pi-person">
                <Face name={person.name} tone={TONES[index % TONES.length] ?? "amber"} />
                <strong className="pi-person__name">{person.name}</strong>
                <span className="pi-muted pi-person__role">{m[ROLE_WORDS[person.role]]()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Face({ name, tone, large }: { name: string; tone: string; large?: boolean }) {
  return (
    <span className="pi-face" data-tone={tone} data-large={large || undefined}>
      <span aria-hidden="true">{initialsOf(name)}</span>
    </span>
  );
}

const resendButtonId = (invitationId: string) => `pi-resend-button-${invitationId}`;

/** What a pending action says to a screen reader while its button is aria-disabled. */
function BusyHint({ id, children }: { id: string; children: string }) {
  return (
    <span id={id} className="ko-visually-hidden">
      {children}
    </span>
  );
}

/** the resend button: the invitation goes again; the button says what it is doing and what became of it. */
function ResendCode({ client, projectId }: { client: ProjectClient; projectId: string }) {
  const m = useMessages();
  const services = useProjectServices();
  const errorText = useErrorText();
  const announce = useAnnounce();
  const queryClient = useQueryClient();
  const resend = useMutation({
    mutationFn: () => services.resendInvitation(client.invitationId ?? ""),
    onSuccess: () => {
      announce(m["web.projectInfo.people.resent"]({ name: client.name }));
      void queryClient.invalidateQueries({ queryKey: ["project-people", projectId] });
    },
  });
  const failure = resend.isError
    ? operationErrorOf(resend.error)
      ? errorText(resend.error)
      : m["web.projectInfo.people.resendFailed"]()
    : undefined;
  const busy = `pi-resend-busy-${client.invitationId}`;
  return (
    <div className="pi-resend">
      <Button
        id={resendButtonId(client.invitationId ?? "")}
        variant="secondary"
        size="sm"
        aria-disabled={resend.isPending ? "true" : undefined}
        onClick={() => {
          if (resend.isPending) return;
          resend.mutate();
        }}
        aria-describedby={
          resend.isPending ? busy : failure ? `pi-resend-${client.invitationId}` : undefined
        }
      >
        {resend.isPending
          ? m["web.projectInfo.people.resending"]()
          : m["web.projectInfo.people.resend"]()}
      </Button>
      {resend.isPending ? (
        <BusyHint id={busy}>{m["web.projectInfo.people.resending"]()}</BusyHint>
      ) : null}
      {failure ? (
        <span id={`pi-resend-${client.invitationId}`} className="pi-small pi-error" role="alert">
          {failure}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The client's way out of the project, after a question: canceling an invitation that was not answered (nothing was
 * shared), or removing a client who joined (her role in the company's space is taken back). Either removes her line, so
 * the keyboard goes to the page heading.
 */
function LeaveAction({
  client,
  projectId,
  onGone,
}: {
  client: ProjectClient;
  projectId: string;
  onGone: () => void;
}) {
  const m = useMessages();
  const services = useProjectServices();
  const errorText = useErrorText();
  const announce = useAnnounce();
  const queryClient = useQueryClient();
  const { layer } = useShell();
  const [asking, setAsking] = useState(false);
  const joined = client.state === "joined";
  const ids = useId();
  const leave = useMutation({
    mutationFn: () =>
      joined
        ? services.removeClient(projectId, client.email)
        : services.cancelClientInvitation(projectId, client.invitationId ?? ""),
    onSuccess: async () => {
      announce(
        m[joined ? "web.projectInfo.people.removed" : "web.projectInfo.people.canceled"]({
          name: client.name,
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ["project-people", projectId] });
      onGone();
    },
  });
  const failure = leave.isError
    ? operationErrorOf(leave.error)
      ? errorText(leave.error)
      : m[joined ? "web.projectInfo.people.removeFailed" : "web.projectInfo.people.cancelFailed"]()
    : undefined;
  const label = joined ? "web.projectInfo.people.remove" : "web.projectInfo.people.cancel";
  const busyLabel = joined ? "web.projectInfo.people.removing" : "web.projectInfo.people.canceling";
  return (
    <div className="pi-resend">
      <Button
        variant="quiet"
        size="sm"
        aria-disabled={leave.isPending ? "true" : undefined}
        aria-describedby={leave.isPending ? `${ids}-busy` : failure ? `${ids}-error` : undefined}
        onClick={() => {
          if (leave.isPending) return;
          leave.reset();
          setAsking(true);
        }}
      >
        {leave.isPending ? m[busyLabel]() : m[label]()}
      </Button>
      {leave.isPending ? <BusyHint id={`${ids}-busy`}>{m[busyLabel]()}</BusyHint> : null}
      {failure ? (
        <span id={`${ids}-error`} className="pi-small pi-error" role="alert">
          {failure}
        </span>
      ) : null}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={m[
          joined ? "web.projectInfo.people.removeTitle" : "web.projectInfo.people.cancelTitle"
        ]({
          name: client.name,
        })}
        description={m[
          joined ? "web.projectInfo.people.removeBody" : "web.projectInfo.people.cancelBody"
        ]()}
        confirmLabel={m[label]()}
        cancelLabel={m[
          joined ? "web.projectInfo.people.removeKeep" : "web.projectInfo.people.cancelKeep"
        ]()}
        tone="danger"
        container={layer}
        onConfirm={() => {
          setAsking(false);
          leave.mutate();
        }}
      />
    </div>
  );
}

function ClientState({
  client,
  projectId,
  onInvite,
  onGone,
  m,
}: {
  client: ProjectClient;
  projectId: string;
  onInvite: (client: ProjectClient) => void;
  onGone: () => void;
  m: WebMessages;
}) {
  const format = useFormat();
  if (client.state === "joined" && client.at) {
    const day = format.date(client.at, { day: "numeric", month: "short" });
    const time = format.time(client.at);
    return (
      <div className="pi-state">
        <Icon name="check_circle" size={18} className="pi-state__icon" />
        <div className="pi-state__text">
          <strong>{m["web.projectInfo.people.joined"]()}</strong>
          <span className="pi-muted pi-small">
            {m["web.projectInfo.people.joinedDetail"]({ day, time })}
          </span>
        </div>
        <LeaveAction client={client} projectId={projectId} onGone={onGone} />
      </div>
    );
  }
  const invited = client.state === "invited";
  return (
    <div className="pi-state">
      {invited ? <Icon name="mark_email_read" size={20} className="pi-state__mail" /> : null}
      <div className="pi-state__text">
        <strong>
          {m[invited ? "web.projectInfo.people.invited" : "web.projectInfo.people.noted"]()}
        </strong>
        <span className="pi-muted pi-small">
          {m[
            invited ? "web.projectInfo.people.invitedDetail" : "web.projectInfo.people.notedDetail"
          ]()}
        </span>
      </div>
      {invited && client.invitationId ? <ResendCode client={client} projectId={projectId} /> : null}
      {invited && client.invitationId ? (
        <LeaveAction client={client} projectId={projectId} onGone={onGone} />
      ) : null}
      {client.state === "noted" ? (
        <Button variant="secondary" size="sm" onClick={() => onInvite(client)}>
          {m["web.projectInfo.people.notedAction"]()}
        </Button>
      ) : null}
    </div>
  );
}
