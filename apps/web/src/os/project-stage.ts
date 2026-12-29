import type { Project, ProjectStage } from "@koklo/contract";
import type { ShellAppStatus } from "@koklo/shell";
import type { WebMessageKey, WebMessages } from "../lib/i18n.tsx";

/**
 * The apps whose work the project is in at each stage (ADR 0002): search ⌘K suggests them when the query names no app,
 * and the project desktop marks them. Keyed by the app's desktop key; an app that is not installed is left out, so the
 * table can name the apps of the sprints to come.
 */
export const STAGE_APPS: Readonly<Record<ProjectStage, readonly string[]>> = {
  idea: ["idea"],
  framing: ["framing", "features", "review", "versions", "mockups"],
  validation: ["versions"],
  construction: ["tickets", "versions"],
  acceptance: ["acceptance"],
  delivery: ["delivery"],
};

/** The project's stage as the tile's line names it ("construction") and as the badge says it ("en cadrage"). */
const LINE_WORDS: Readonly<Record<ProjectStage, WebMessageKey>> = {
  idea: "web.project.stage.idea",
  framing: "web.project.stage.framing",
  validation: "web.project.stage.validation",
  construction: "web.project.stage.construction",
  acceptance: "web.project.stage.acceptance",
  delivery: "web.project.stage.delivery",
};
const BADGE_WORDS: Readonly<Record<ProjectStage, WebMessageKey>> = {
  idea: "web.project.stageNow.idea",
  framing: "web.project.stageNow.framing",
  validation: "web.project.stageNow.validation",
  construction: "web.project.stageNow.construction",
  acceptance: "web.project.stageNow.acceptance",
  delivery: "web.project.stageNow.delivery",
};

type Told = Pick<Project, "version" | "stage">;

/** "v0.1.0 · construction", under the project's tile; none for the client side, who is told no version. */
export function projectLine(m: WebMessages, project: Told): string | null {
  if (!project.version || !project.stage) return null;
  return m["web.project.line"]({
    version: project.version,
    stage: m[LINE_WORDS[project.stage]](),
  });
}

/** "v0.1.0 · en cadrage", the badge after the project's name in the top bar; none for the client side. */
export function projectBadge(m: WebMessages, project: Told): string | null {
  if (!project.version || !project.stage) return null;
  return m["web.project.line"]({
    version: project.version,
    stage: m[BADGE_WORDS[project.stage]](),
  });
}

/** The badge is amber while the version waits for the client (KO-506, board FinVersionsChezMarie). */
export const projectBadgeTone = (project: Pick<Project, "stage">): "waiting" | undefined =>
  project.stage === "validation" ? "waiting" : undefined;

/**
 * What the shell is told about the apps of an open project: the apps of its stage are current. The client side gets
 * nothing: a stage is the agency's word (ux-rules, "Client side").
 */
export function appStatusOf(
  project: Told | undefined,
  appKeys: readonly string[],
): Record<string, ShellAppStatus> {
  if (!project?.stage) return {};
  const installed = new Set(appKeys);
  return Object.fromEntries(
    STAGE_APPS[project.stage]
      .filter((key) => installed.has(key))
      .map((key) => [key, { current: true }]),
  );
}
