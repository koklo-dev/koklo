import { Button, Skeleton } from "@koklo/ui";
import { ORPCError } from "@orpc/client";
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { useMessages } from "../lib/i18n.tsx";
import { useProjectServices } from "./services.ts";

export function Page({
  title,
  subtitle,
  children,
  action,
  titleRef,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  /** The heading takes the keyboard when the row a person acted on is gone (not a tab stop). */
  titleRef?: React.Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="pi-page">
      <header className="pi-head">
        <div>
          <h1 className="pi-title" ref={titleRef} tabIndex={-1}>
            {title}
          </h1>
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
export function Loaded<T>({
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

/** The project as the person may read it (`projects.get`: `project.read`, which every role that sees the project holds). */
export function useProject(projectId: string) {
  const services = useProjectServices();
  return useQuery({
    queryKey: ["project-info", projectId],
    queryFn: () => services.project(projectId),
  });
}
