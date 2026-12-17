import type { ProjectPeople } from "@koklo/contract";
import type { AppWindowProps } from "@koklo/shell";
import { initialsOf } from "@koklo/shell";
import { Button, EmptyState, Icon, Skeleton, useFormat } from "@koklo/ui";
import { ORPCError } from "@orpc/client";
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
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

/** The call was refused: the person's role does not hold the permission (a client reaching an agency page). */
const refused = (error: unknown) => error instanceof ORPCError && error.code === "FORBIDDEN";

/**
 * What a page shows while its data is not there: a skeleton while it loads, never forever. A refusal says the page is
 * not for her role (nothing to retry); any other failure says it and offers to try again.
 */
function Loaded<T>({
  query,
  children,
  width = "50%",
}: {
  query: UseQueryResult<T>;
  children: (data: T) => React.ReactNode;
  width?: string;
}) {
  const m = useMessages();
  if (query.data !== undefined) return children(query.data);
  if (query.isError) {
    const forbidden = refused(query.error);
    return (
      <div className="pi-error" role="alert">
        <span>{m[forbidden ? "web.projectInfo.forbidden" : "web.projectInfo.loadFailed"]()}</span>
        {forbidden ? null : (
          <Button size="sm" onClick={() => void query.refetch()}>
            {m["web.projectInfo.retry"]()}
          </Button>
        )}
      </div>
    );
  }
  return <Skeleton width={width} />;
}

/** The project as the person may read it: the list of her projects, which every role may call (not the creation status). */
function useProject(projectId: string) {
  const services = useProjectServices();
  return useQuery({
    queryKey: ["project-info", projectId],
    queryFn: async () => {
      const project = await services.project(projectId);
      if (!project) throw new Error("Project not found");
      return project;
    },
  });
}

function OverviewPage({ projectId }: { projectId: string }) {
  const m = useMessages();
  const project = useProject(projectId);
  return (
    <Page title={m["web.projectInfo.overview.title"]()}>
      <Loaded query={project}>
        {(data) => (
          <section className="pi-section">
            <h2 className="pi-heading">{m["web.projectInfo.overview.idea"]()}</h2>
            <p className="pi-text">{data.description ?? m["web.projectInfo.overview.noIdea"]()}</p>
          </section>
        )}
      </Loaded>
    </Page>
  );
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
      <Loaded query={people} width="60%">
        {(data) => <PeopleLists data={data} />}
      </Loaded>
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
