import type { GithubRepo } from "@koklo/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { orpc } from "../lib/api.ts";
import { useErrorText, useMessages } from "../lib/i18n.tsx";
import { InstallGithubButton } from "./settings-app.tsx";

/**
 * Nouveau projet : un dépôt de spec accessible à l'application GitHub de l'organisation. Avec des dépôts git locaux
 * (développement), le propriétaire et le nom suffisent.
 */
export function ProjectSetupApp({
  canManage,
  onCreated,
}: {
  canManage: boolean;
  onCreated: (projectId: string) => void;
}) {
  const m = useMessages();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const { data: github } = useQuery({
    ...orpc.settings.getGithub.queryOptions(),
    enabled: canManage,
  });
  const [installationId, setInstallationId] = useState<number>();
  const chosenInstallation = installationId ?? github?.installations[0]?.installationId;
  const repos = useQuery({
    ...orpc.settings.listGithubRepos.queryOptions({
      input: { installationId: chosenInstallation ?? 0 },
    }),
    enabled: github?.mode === "github" && chosenInstallation !== undefined,
  });
  const [repo, setRepo] = useState<GithubRepo>();
  const create = useMutation(
    orpc.projects.create.mutationOptions({
      onSuccess: async (project) => {
        await queryClient.invalidateQueries({ queryKey: orpc.projects.list.key() });
        onCreated(project.id);
      },
    }),
  );

  if (!canManage) {
    return <p className="muted pad">{m["web.projectSetup.notAllowed"]()}</p>;
  }
  if (!github) return <div className="pad" aria-busy="true" />;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    if (github.mode === "local") {
      create.mutate({
        name,
        repoOwner: String(form.get("owner")),
        repoName: String(form.get("repo")),
        branch: "main",
        specPath: "spec",
      });
      return;
    }
    if (!repo || chosenInstallation === undefined) return;
    create.mutate({
      name: name || repo.name,
      installationId: chosenInstallation,
      repoOwnerKind: repo.ownerKind,
      repoOwner: repo.owner,
      repoName: repo.name,
      branch: repo.defaultBranch,
      specPath: "spec",
    });
  };

  if (github.mode === "github" && github.installations.length === 0) {
    return (
      <div className="pad stack narrow">
        <h2>{m["web.projectSetup.connectGithub"]()}</h2>
        <p className="muted">{m["web.projectSetup.connectGithubIntro"]()}</p>
        <InstallGithubButton configured={github.configured} />
      </div>
    );
  }

  return (
    <form className="pad stack narrow" onSubmit={submit}>
      <p className="muted">{m["web.projectSetup.intro"]()}</p>
      {github.mode === "local" ? (
        <div className="row">
          <label className="field">
            <span>{m["web.projectSetup.repoOwner"]()}</span>
            <input name="owner" required defaultValue="acme" />
          </label>
          <label className="field">
            <span>{m["web.projectSetup.repo"]()}</span>
            <input name="repo" required defaultValue="demo" />
          </label>
        </div>
      ) : (
        <>
          {github.installations.length > 1 && (
            <label className="field">
              <span>{m["web.projectSetup.githubAccount"]()}</span>
              <select
                value={chosenInstallation}
                onChange={(event) => {
                  setInstallationId(Number(event.target.value));
                  setRepo(undefined);
                }}
              >
                {github.installations.map((installation) => (
                  <option key={installation.installationId} value={installation.installationId}>
                    {installation.accountLogin}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>{m["web.projectSetup.specRepo"]()}</span>
            <select
              required
              value={repo ? `${repo.owner}/${repo.name}` : ""}
              onChange={(event) =>
                setRepo(repos.data?.find((r) => `${r.owner}/${r.name}` === event.target.value))
              }
            >
              <option value="" disabled>
                {repos.isLoading ? m["web.common.loading"]() : m["web.projectSetup.chooseRepo"]()}
              </option>
              {repos.data?.map((r) => (
                <option key={`${r.owner}/${r.name}`} value={`${r.owner}/${r.name}`}>
                  {m[
                    r.private ? "web.projectSetup.privateRepoOption" : "web.projectSetup.repoOption"
                  ]({ owner: r.owner, name: r.name })}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <label className="field">
        <span>{m["web.projectSetup.projectName"]()}</span>
        <input
          name="name"
          required={github.mode === "local"}
          placeholder={repo?.name ?? m["web.projectSetup.projectNamePlaceholder"]()}
        />
      </label>
      <button type="submit" className="button" disabled={create.isPending}>
        {m["web.projectSetup.create"]()}
      </button>
      {create.error && <p className="callout callout-error">{errorText(create.error)}</p>}
    </form>
  );
}
