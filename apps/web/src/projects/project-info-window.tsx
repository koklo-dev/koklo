import type { ProjectPeople } from "@koklo/contract";
import type { AppWindowProps } from "@koklo/shell";
import { initialsOf } from "@koklo/shell";
import { Button, EmptyState, Icon, Skeleton, useFormat } from "@koklo/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useMessages, type WebMessages } from "../lib/i18n.tsx";
import { useDesktop } from "../os/desktop-context.tsx";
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

/**
 * Project info (boards FinProjetSansClient, FinProjetSombre): the project in brief, the people on it, its repository.
 * One window, three pages; the left bar of the module says which. The invitation of a client arrives with KO-304.
 */
export default function ProjectInfoWindow({ path }: AppWindowProps) {
  const { projectId } = useDesktop();
  if (!projectId) return null;
  if (path.startsWith("/people")) return <PeoplePage projectId={projectId} />;
  if (path.startsWith("/repository")) return <RepositoryPage projectId={projectId} />;
  return <OverviewPage projectId={projectId} />;
}

function Page({
  title,
  subtitle,
  children,
  action,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="pi-page">
      <header className="pi-head">
        <div>
          <h1 className="pi-title">{title}</h1>
          {subtitle ? <p className="pi-subtitle">{subtitle}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </div>
  );
}

function useStatus(projectId: string) {
  const services = useProjectServices();
  return useQuery({
    queryKey: ["project-creation", projectId],
    queryFn: () => services.status(projectId),
  });
}

function OverviewPage({ projectId }: { projectId: string }) {
  const m = useMessages();
  const services = useProjectServices();
  const project = useQuery({
    queryKey: ["project-info", projectId],
    queryFn: () => services.project(projectId),
  });
  return (
    <Page title={m["web.projectInfo.overview.title"]()}>
      {project.data ? (
        <section className="pi-section">
          <h2 className="pi-heading">{m["web.projectInfo.overview.idea"]()}</h2>
          <p className="pi-text">
            {project.data.description ?? m["web.projectInfo.overview.noIdea"]()}
          </p>
        </section>
      ) : (
        <Skeleton width="50%" />
      )}
    </Page>
  );
}

function RepositoryPage({ projectId }: { projectId: string }) {
  const m = useMessages();
  const status = useStatus(projectId);
  return (
    <Page title={m["web.projectInfo.repository.title"]()}>
      {status.data ? (
        <p className="pi-text pi-mono">
          {m["web.projectInfo.repository.detail"]({
            repository: `${status.data.repo.owner}/${status.data.repo.name}`,
            branch: status.data.repo.branch,
          })}
        </p>
      ) : (
        <Skeleton width="50%" />
      )}
    </Page>
  );
}

function PeoplePage({ projectId }: { projectId: string }) {
  const m = useMessages();
  const services = useProjectServices();
  const [soon, setSoon] = useState(false);
  const people = useQuery({
    queryKey: ["project-people", projectId],
    queryFn: () => services.people(projectId),
  });
  return (
    <Page
      title={m["web.projectInfo.people.title"]()}
      subtitle={m["web.projectInfo.people.subtitle"]()}
      action={
        <div className="pi-invite">
          <Button variant="primary" onClick={() => setSoon(true)}>
            <Icon name="person_add" size={18} />
            {m["web.projectInfo.people.invite"]()}
          </Button>
          {soon ? (
            <p className="pi-soon" role="status">
              {m["web.projectInfo.people.inviteSoon"]()}
            </p>
          ) : null}
        </div>
      }
    >
      {people.isError ? (
        <div className="pi-error" role="alert">
          <span>{m["web.projectInfo.people.loadFailed"]()}</span>
          <Button size="sm" onClick={() => void people.refetch()}>
            {m["web.projectInfo.people.retry"]()}
          </Button>
        </div>
      ) : people.data ? (
        <PeopleLists data={people.data} />
      ) : (
        <Skeleton width="60%" />
      )}
    </Page>
  );
}

function PeopleLists({ data }: { data: ProjectPeople }) {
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
                    <span className="pi-muted"> · {m["web.projectInfo.role.client"]()}</span>
                  </span>
                  <span className="pi-muted pi-small">{client.email}</span>
                </div>
                <ClientState client={client} m={m} />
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

function ClientState({ client, m }: { client: ProjectPeople["clients"][number]; m: WebMessages }) {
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
    </div>
  );
}
