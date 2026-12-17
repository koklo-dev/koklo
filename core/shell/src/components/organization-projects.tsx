import { Icon } from "@koklo/ui";
import type { CSSProperties } from "react";
import { useShellInternals } from "../shell-context.tsx";
import { initialsOf } from "../state/people.ts";
import type { ShellProjects } from "../types.ts";

/** Monogram colours of projects that bring none: the same name always gets the same one (boards FinOrg*). */
const PROJECT_COLORS = ["#5b3fd9", "#0e7490", "#b45309", "#be185d", "#15803d", "#1d4ed8"] as const;

export function projectColorOf(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return PROJECT_COLORS[hash % PROJECT_COLORS.length] ?? PROJECT_COLORS[0];
}

/**
 * The organization's projects as icons, with the "Nouveau projet" tile last (FinOrg, FinOrgPremierJour): the tile says
 * where to start while there is no project yet.
 */
export function OrganizationProjects({ projects }: { projects: ShellProjects }) {
  const { m } = useShellInternals();
  const first = projects.items.length === 0;
  return (
    <nav aria-label={m["shell.projects.label"]()} className="ko-shell-projects">
      <ul className="ko-shell-projects__list">
        {projects.items.map((project) => (
          <li key={project.id}>
            <button
              type="button"
              className="ko-shell-projects__item"
              data-project={project.id}
              onClick={() => projects.onOpen(project.id)}
            >
              <span
                aria-hidden="true"
                className="ko-shell-projects__tile"
                style={
                  {
                    "--ko-project-color": project.color ?? projectColorOf(project.name),
                  } as CSSProperties
                }
              >
                {initialsOf(project.name)}
              </span>
              <span className="ko-shell-projects__name">{project.name}</span>
              {project.detail ? (
                <span className="ko-shell-projects__detail">{project.detail}</span>
              ) : null}
            </button>
          </li>
        ))}
        {projects.onNew ? (
          <li>
            <button
              type="button"
              className="ko-shell-projects__item"
              data-project="new"
              onClick={projects.onNew}
            >
              <span aria-hidden="true" className="ko-shell-projects__tile is-new">
                <Icon name="add" size={32} />
              </span>
              <span className="ko-shell-projects__name">{m["shell.projects.new"]()}</span>
              <span
                className={
                  first ? "ko-shell-projects__detail is-start" : "ko-shell-projects__detail"
                }
              >
                {first ? m["shell.projects.newFirst"]() : m["shell.projects.newHint"]()}
              </span>
            </button>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
