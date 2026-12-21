import type {
  ClientInvitationRole,
  GithubRepo,
  Project,
  ProjectClient,
  ProjectCreationStatus,
  ProjectPeople,
  RepositoryChoice,
} from "@koklo/contract";
import { createContext, useContext } from "react";
import { client } from "../lib/api.ts";

/** What the form sends: the arguments of `projects.create`. */
export interface NewProjectInput {
  readonly name: string;
  readonly description: string | null;
  readonly client: { readonly name: string; readonly email: string } | null;
  readonly repository: RepositoryChoice;
}

/** What the invitation form sends: the arguments of `project-info.inviteClient`. */
export interface InviteClientInput {
  readonly projectId: string;
  readonly name: string;
  readonly email: string;
  readonly company: string;
  readonly role: ClientInvitationRole;
}

/** What the GitHub connection of the organization lets the form offer. */
export interface GithubChoices {
  /** `local`: development, repositories live on the disk. */
  readonly mode: "github" | "local";
  readonly configured: boolean;
  readonly installations: readonly {
    readonly installationId: number;
    readonly accountLogin: string;
  }[];
}

/**
 * What the new project window asks of the platform, as plain functions: the screen calls the operations; the demo
 * page (`/dev/shell`) answers from the boards' data, with no API.
 */
export interface ProjectServices {
  github(): Promise<GithubChoices>;
  repos(installationId: number): Promise<readonly GithubRepo[]>;
  create(input: NewProjectInput): Promise<Project>;
  status(projectId: string): Promise<ProjectCreationStatus>;
  retry(projectId: string): Promise<void>;
  people(projectId: string): Promise<ProjectPeople>;
  /** Invites a client to the project (`project-info.inviteClient`); the screen's click is the confirmation. */
  inviteClient(input: InviteClientInput): Promise<ProjectClient>;
  /** Cancels a client's invitation before she accepts it (`project-info.cancelClientInvitation`). */
  cancelClientInvitation(projectId: string, invitationId: string): Promise<void>;
  /** Takes a client who joined off the project (`project-info.removeClient`); the screen asks first. */
  removeClient(projectId: string, email: string): Promise<void>;
  /** "Resend the code": the same invitation, sent again (`team.resendInvitation`). */
  resendInvitation(invitationId: string): Promise<void>;
  /** One project, as `projects.get` gives it. */
  project(projectId: string): Promise<Project>;
  /** Changes its name and sentence (`projects.update`): what is left out stays. */
  update(input: ProjectChanges): Promise<Project>;
}

/** The arguments of `projects.update`. */
export interface ProjectChanges {
  readonly projectId: string;
  readonly name?: string;
  readonly description?: string | null;
}

export const apiServices: ProjectServices = {
  github: async () => {
    const github = await client.settings.getGithub();
    return {
      mode: github.mode,
      configured: github.configured,
      installations: github.installations,
    };
  },
  repos: (installationId) => client.settings.listGithubRepos({ installationId }),
  create: (input) => client.projects.create(input),
  status: (projectId) => client.projects.creationStatus({ projectId }),
  retry: async (projectId) => {
    await client.projects.retryCreation({ projectId });
  },
  people: (projectId) => client.projects.people({ projectId }),
  inviteClient: (input) => client["project-info"].inviteClient(input),
  cancelClientInvitation: async (projectId, invitationId) => {
    await client["project-info"].cancelClientInvitation({ projectId, invitationId });
  },
  removeClient: async (projectId, email) => {
    await client["project-info"].removeClient({ projectId, email });
  },
  resendInvitation: async (invitationId) => {
    await client.team.resendInvitation({ invitationId });
  },
  project: (projectId) => client.projects.get({ projectId }),
  update: (input) => client.projects.update(input),
};

const ServicesContext = createContext<ProjectServices>(apiServices);

export const ProjectServicesProvider = ServicesContext.Provider;

export function useProjectServices(): ProjectServices {
  return useContext(ServicesContext);
}
