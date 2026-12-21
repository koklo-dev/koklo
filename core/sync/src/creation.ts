import {
  type Executor,
  invitations,
  projectClientInvitations,
  projectCreations,
  projects,
} from "@koklo/db";
import { emitIdeaIndex, emitIdeaPage } from "@koklo/schema";
import { and, eq, sql } from "drizzle-orm";

/**
 * pg-boss queue of project creation (KO-106), `module.name` like every job (naming guide). One job per project, only
 * `{ projectId }`: the name, the sentence and the client's address stay in the database, never in the queue.
 */
export const CREATION_QUEUE = "project-info.create-repository";
export type CreationJob = { readonly projectId: string };

/** The steps the person sees, in order (boards FinProjetCreation, FinProjetPret). */
export const CREATION_STEPS = ["project", "repository", "spec", "client"] as const;
export type CreationStepId = (typeof CREATION_STEPS)[number];

/** `waiting` is shown as an empty circle, `running` as the spinner, `failed` as the flagged step with the retry button. */
export type CreationStepView = "waiting" | "running" | "done" | "failed";

/**
 * Why a step failed, a code the screen turns into a sentence: the provider's own message never leaves the worker.
 * `unavailable`: GitHub (or the disk) did not answer, trying again may work; `refused`: the access was refused or
 * removed, the organization must reconnect GitHub; `missing`: the linked repository is not there; `unexpected`.
 */
export const CREATION_FAILURES = ["unavailable", "refused", "missing", "unexpected"] as const;
export type CreationFailure = (typeof CREATION_FAILURES)[number];

export interface CreationStatus {
  readonly projectId: string;
  readonly name: string;
  /** `running` until both repository steps are done; `failed` as soon as one is flagged. */
  readonly state: "running" | "failed" | "done";
  readonly steps: { readonly id: CreationStepId; readonly state: CreationStepView }[];
  /** The step that failed and why, when `state` is `failed`. */
  readonly failure: { readonly step: CreationStepId; readonly code: CreationFailure } | null;
  readonly repo: { readonly owner: string; readonly name: string; readonly branch: string };
  readonly mode: "create" | "link";
  /** The person gave a sentence: the idea's first page is written from it. */
  readonly idea: boolean;
  /**
   * Still running, but nothing moved for a long time (the worker was stopped, the job lost): the screen offers the retry,
   * which hands the creation to the worker again.
   */
  readonly stalled: boolean;
  /** The client named in the form; `invited` once her invitation was sent (KO-304), which the last step reports. */
  readonly client: {
    readonly name: string;
    readonly email: string;
    readonly invited: boolean;
  } | null;
}

type CreationRow = typeof projectCreations.$inferSelect;
type ProjectRow = typeof projects.$inferSelect;

const isFailure = (value: string | null): value is CreationFailure =>
  CREATION_FAILURES.some((code) => code === value);

/** How long a creation may stay `running` without a sign of life before it is offered a retry. */
export const STALLED_AFTER_MS = 2 * 60 * 1000;

/**
 * The steps of a creation, from its row. The client's step follows the spec: it is done once the project is laid down
 * (the API tries her invitation when the project is made; `client.invited` tells whether it went).
 */
export function creationStatusOf(
  project: Pick<ProjectRow, "id" | "name" | "repoOwner" | "repoName" | "branch" | "description">,
  creation: CreationRow,
  now: Date = new Date(),
  /** The client's invitation was sent (a row of `project_client_invitations` for her address). */
  invited = false,
): CreationStatus {
  const client =
    creation.clientName !== null && creation.clientEmail !== null
      ? { name: creation.clientName, email: creation.clientEmail, invited }
      : null;
  const failed =
    creation.repository === "failed" ? "repository" : creation.spec === "failed" ? "spec" : null;
  // The invitation is attempted when the project is made, before the worker lays the spec down: once the spec is done the
  // attempt is over. A refused one (already a member, a budget spent) leaves her noted; the step is then done with a note
  // (`client.invited` false) and never waits for something that will not come.
  const clientStep: CreationStepView = creation.spec === "done" ? "done" : "waiting";
  const steps: CreationStatus["steps"] = [
    { id: "project", state: "done" },
    { id: "repository", state: creation.repository },
    { id: "spec", state: creation.spec },
    ...(client ? [{ id: "client" as const, state: clientStep }] : []),
  ];
  const done = creation.repository === "done" && creation.spec === "done";
  const stalled =
    !failed && !done && now.getTime() - creation.updatedAt.getTime() > STALLED_AFTER_MS;
  return {
    projectId: project.id,
    name: project.name,
    state: failed ? "failed" : done ? "done" : "running",
    steps,
    failure: failed
      ? { step: failed, code: isFailure(creation.failure) ? creation.failure : "unexpected" }
      : null,
    repo: { owner: project.repoOwner, name: project.repoName, branch: project.branch },
    mode: creation.mode,
    idea: (project.description ?? "").trim() !== "",
    stalled,
    client,
  };
}

/**
 * Where a project's creation stands. A project made before KO-106 has no row: it was made by hand, its repository
 * exists, so it reads as done.
 */
export async function readCreation(
  db: Executor,
  projectId: string,
): Promise<CreationStatus | undefined> {
  const [row] = await db
    .select({ project: projects, creation: projectCreations })
    .from(projects)
    .leftJoin(projectCreations, eq(projectCreations.projectId, projects.id))
    .where(eq(projects.id, projectId));
  if (!row) return undefined;
  if (!row.creation) {
    return {
      projectId,
      name: row.project.name,
      state: "done",
      steps: CREATION_STEPS.filter((id) => id !== "client").map((id) => ({
        id,
        state: "done" as const,
      })),
      failure: null,
      repo: {
        owner: row.project.repoOwner,
        name: row.project.repoName,
        branch: row.project.branch,
      },
      mode: "link",
      idea: (row.project.description ?? "").trim() !== "",
      stalled: false,
      client: null,
    };
  }
  return creationStatusOf(
    row.project,
    row.creation,
    new Date(),
    await clientInvited(db, projectId, row.creation.clientEmail),
  );
}

/** Whether an invitation to the project was sent to the address named at creation (waiting, accepted or since closed). */
async function clientInvited(db: Executor, projectId: string, email: string | null) {
  if (email === null) return false;
  const [row] = await db
    .select({ id: invitations.id })
    .from(projectClientInvitations)
    .innerJoin(invitations, eq(invitations.id, projectClientInvitations.invitationId))
    .where(
      and(
        eq(projectClientInvitations.projectId, projectId),
        eq(sql`lower(${invitations.email})`, email.toLowerCase()),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** The manifest a spec repository starts from: a repository that has it is Koklo's already, never laid down twice. */
export const SPEC_MANIFEST = "koklo.project.yaml";

/** The five pages every idea starts with, in order (slugs are the Idea module's page ids). */
const IDEA_TEMPLATE_PAGES = [
  { slug: "besoin", title: "Le besoin" },
  { slug: "pour-qui", title: "Pour qui" },
  { slug: "objectifs", title: "Ce qui doit changer" },
  { slug: "perimetre", title: "Ce qui attendra" },
  { slug: "concurrence", title: "Concurrence" },
] as const;

/**
 * The idea's first page, from the sentence the person gave (board FinProjetCreation, third step):
 * `idea/besoin.md` (the need, the one required page) and the index of the five template pages. Without a sentence there is no page: the idea starts empty, the Idea app proposes the
 * rest. Written in the sentence's own words, never translated: it is the person's text.
 */
export function ideaFiles(input: {
  readonly sentence: string | null;
  readonly author: string;
  readonly at: Date;
}): { path: string; content: string }[] {
  const sentence = input.sentence?.trim();
  if (!sentence) return [];
  const updatedAt = input.at.toISOString();
  return [
    {
      path: "idea/besoin.md",
      content: emitIdeaPage({
        slug: "besoin",
        title: "Le besoin",
        status: "draft",
        required: true,
        origin: "user",
        updatedAt,
        contributors: [input.author],
        contentMd: `${sentence}\n`,
      }),
    },
    {
      path: "idea/_index.yaml",
      content: emitIdeaIndex({
        structure: "cadrage-par-defaut",
        pages: IDEA_TEMPLATE_PAGES.map((page, index) => ({
          ...page,
          position: index + 1,
          required: page.slug === "besoin",
          origin: page.slug === "besoin" ? ("user" as const) : ("template" as const),
        })),
      }),
    },
  ];
}
