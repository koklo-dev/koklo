import type { ProjectClient, ProjectPeople } from "@koklo/contract";
import { operationErrorOf } from "@koklo/contract/client";
import type { AppWindowProps } from "@koklo/shell";
import { initialsOf } from "@koklo/shell";
import { Button, EmptyState, Icon, useAnnounce, useFormat } from "@koklo/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
              repository: `${data.repoOwner}/${data.repoName}`,
              branch: data.branch,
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
  const people = useQuery({
    queryKey: ["project-people", projectId],
    queryFn: () => services.people(projectId),
  });
  const open = (client?: ProjectClient) => {
    setNoted(client);
    setInviting(true);
  };
  return (
    <Page
      title={m["web.projectInfo.people.title"]()}
      subtitle={m["web.projectInfo.people.subtitle"]()}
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
        {(data) => <PeopleLists data={data} onInvite={open} projectId={projectId} />}
      </Loaded>
      <InviteClientDialog
        open={inviting}
        onOpenChange={setInviting}
        projectId={projectId}
        projectName={project.data?.name ?? ""}
        noted={noted}
        onSent={() => {
          void queryClient.invalidateQueries({ queryKey: ["project-people", projectId] });
          void queryClient.invalidateQueries({ queryKey: ["project-creation", projectId] });
        }}
      />
    </Page>
  );
}

function PeopleLists({
  data,
  projectId,
  onInvite,
}: {
  data: ProjectPeople;
  projectId: string;
  onInvite: (client: ProjectClient) => void;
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
                <ClientState client={client} projectId={projectId} onInvite={onInvite} m={m} />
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
  return (
    <div className="pi-resend">
      <Button
        variant="secondary"
        size="sm"
        disabled={resend.isPending}
        onClick={() => resend.mutate()}
        aria-describedby={failure ? `pi-resend-${client.invitationId}` : undefined}
      >
        {resend.isPending
          ? m["web.projectInfo.people.resending"]()
          : m["web.projectInfo.people.resend"]()}
      </Button>
      {failure ? (
        <span id={`pi-resend-${client.invitationId}`} className="pi-small pi-error" role="alert">
          {failure}
        </span>
      ) : null}
    </div>
  );
}

function ClientState({
  client,
  projectId,
  onInvite,
  m,
}: {
  client: ProjectClient;
  projectId: string;
  onInvite: (client: ProjectClient) => void;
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
      {client.state === "noted" ? (
        <Button variant="secondary" size="sm" onClick={() => onInvite(client)}>
          {m["web.projectInfo.people.notedAction"]()}
        </Button>
      ) : null}
    </div>
  );
}
