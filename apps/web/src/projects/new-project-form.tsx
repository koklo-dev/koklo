import type { GithubRepo } from "@koklo/contract";
import { Button, Icon } from "@koklo/ui";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, type Ref, useEffect, useId, useRef, useState } from "react";
import { InstallGithubButton } from "../apps/settings-app.tsx";
import { useMessages } from "../lib/i18n.tsx";
import { repositoryNameOf } from "./repository-name.ts";
import type { ServerProblems } from "./server-problems.ts";
import { type GithubChoices, type NewProjectInput, useProjectServices } from "./services.ts";

type Problems = Partial<
  Record<"name" | "clientName" | "clientEmail" | "repoOwner" | "repoName" | "repoPick", true>
>;

/** The server's field a local one belongs to. */
const serverKey = (key: keyof Problems): keyof ServerProblems =>
  key === "repoOwner" || key === "repoName" || key === "repoPick" ? "repository" : key;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface NewProjectFormProps {
  /** The organization's address: the owner of the repository Koklo creates with local git repositories. */
  readonly organizationSlug: string;
  readonly github: GithubChoices | undefined;
  readonly pending: boolean;
  /** What the server refused, field by field: said under the field, the keyboard goes to the first one. */
  readonly problems: ServerProblems;
  /** What went wrong when the project could not be created and no field is to blame. */
  readonly failure: string | undefined;
  readonly onSubmit: (input: NewProjectInput) => void;
  readonly onCancel: () => void;
  /** The first field: the window opens with the keyboard there. */
  readonly nameRef: Ref<HTMLInputElement>;
}

/**
 * The new project window's form (board FinProjetNouveau): a name, the idea in one sentence, the client, and where the
 * repository comes from. Only the name is required; what is wrong is said under the field and the keyboard goes to the
 * first one, since a screen reader does not see a red border. The API checks everything again.
 */
export function NewProjectForm({
  organizationSlug,
  github,
  pending,
  problems: refused,
  failure,
  onSubmit,
  onCancel,
  nameRef,
}: NewProjectFormProps) {
  const m = useMessages();
  const ids = useId();
  const [name, setName] = useState("");
  const [idea, setIdea] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [mode, setMode] = useState<"create" | "link">("create");
  const [linkOwner, setLinkOwner] = useState("");
  const [linkName, setLinkName] = useState("");
  const [picked, setPicked] = useState("");
  const [problems, setProblems] = useState<Problems>({});
  const fields = useRef<Record<string, HTMLElement | null>>({});
  const remember = (key: string) => (element: HTMLElement | null) => {
    fields.current[key] = element;
  };

  // The server refused a field: the keyboard goes there, as for a mistake found here.
  useEffect(() => {
    const first = (["name", "idea", "clientName", "clientEmail", "repository"] as const).find(
      (key) => refused[key] !== undefined,
    );
    if (!first) return;
    const target =
      first === "repository"
        ? (fields.current.repoPick ?? fields.current.repoName ?? fields.current.repoOwner)
        : fields.current[first];
    target?.focus();
  }, [refused]);

  const installation = github?.installations[0];
  const local = github?.mode === "local";
  const canCreate = github !== undefined && (local || installation !== undefined);
  const owner = local ? organizationSlug : (installation?.accountLogin ?? "");
  const services = useProjectServices();
  const repos = useQuery({
    queryKey: ["github-repos", installation?.installationId],
    queryFn: () => services.repos(installation?.installationId ?? 0),
    enabled: mode === "link" && github?.mode === "github" && installation !== undefined,
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found: Problems = {};
    const trimmed = name.trim();
    if (trimmed === "") found.name = true;
    const hasClient = clientName.trim() !== "" || clientEmail.trim() !== "";
    if (hasClient && clientName.trim() === "") found.clientName = true;
    if (hasClient && !EMAIL.test(clientEmail.trim())) found.clientEmail = true;
    let repository: NewProjectInput["repository"] = { mode: "create", installationId: null };
    if (mode === "link") {
      const repo = github?.mode === "github" ? pickedRepo(repos.data, picked) : undefined;
      if (github?.mode === "github") {
        if (!repo || !installation) found.repoPick = true;
        else
          repository = {
            mode: "link",
            installationId: installation.installationId,
            repoOwnerKind: repo.ownerKind,
            repoOwner: repo.owner,
            repoName: repo.name,
            branch: repo.defaultBranch,
            specPath: null,
          };
      } else {
        if (linkOwner.trim() === "") found.repoOwner = true;
        if (linkName.trim() === "") found.repoName = true;
        repository = {
          mode: "link",
          installationId: null,
          repoOwnerKind: "organization",
          repoOwner: linkOwner.trim(),
          repoName: linkName.trim(),
          branch: "main",
          specPath: "spec",
        };
      }
    }
    setProblems(found);
    const first = (
      ["name", "clientName", "clientEmail", "repoPick", "repoOwner", "repoName"] as const
    ).find((key) => found[key]);
    if (first) {
      fields.current[first]?.focus();
      return;
    }
    onSubmit({
      name: trimmed,
      description: idea.trim() === "" ? null : idea.trim(),
      client: hasClient ? { name: clientName.trim(), email: clientEmail.trim() } : null,
      repository,
    });
  };

  const described = (key: keyof Problems, ...others: string[]) =>
    [problems[key] || refused[serverKey(key)] ? `${ids}-${key}-error` : "", ...others]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <form className="np-form" onSubmit={submit} noValidate>
      <div className="np-field">
        <label htmlFor={`${ids}-name`} className="np-label">
          {m["web.newProject.name"]()}
        </label>
        <div className="np-input" data-invalid={problems.name || refused.name || undefined}>
          <input
            id={`${ids}-name`}
            ref={(element) => {
              remember("name")(element);
              if (typeof nameRef === "function") nameRef(element);
              else if (nameRef) nameRef.current = element;
            }}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            autoComplete="off"
            aria-invalid={problems.name || refused.name ? true : undefined}
            aria-describedby={described("name")}
            aria-required="true"
          />
        </div>
        {problems.name || refused.name ? (
          <span id={`${ids}-name-error`} className="np-error" role="alert">
            {problems.name ? m["web.newProject.errorName"]() : refused.name}
          </span>
        ) : null}
      </div>

      <div className="np-field">
        <label htmlFor={`${ids}-idea`} className="np-label">
          {m["web.newProject.idea"]()}{" "}
          <span className="np-optional">{m["web.newProject.optional"]()}</span>
        </label>
        <textarea
          id={`${ids}-idea`}
          className="np-textarea"
          rows={2}
          maxLength={500}
          value={idea}
          onChange={(event) => setIdea(event.target.value)}
          ref={remember("idea")}
          aria-invalid={refused.idea ? true : undefined}
          aria-describedby={[refused.idea ? `${ids}-idea-error` : "", `${ids}-idea-hint`]
            .filter(Boolean)
            .join(" ")}
        />
        {refused.idea ? (
          <span id={`${ids}-idea-error`} className="np-error" role="alert">
            {refused.idea}
          </span>
        ) : null}
        <span id={`${ids}-idea-hint`} className="np-hint">
          {m["web.newProject.ideaHint"]()}
        </span>
      </div>

      <div className="np-field">
        <label htmlFor={`${ids}-client`} className="np-label">
          {m["web.newProject.client"]()}{" "}
          <span className="np-optional">{m["web.newProject.optional"]()}</span>
        </label>
        <div className="np-pair">
          <div
            className="np-input"
            data-invalid={problems.clientName || refused.clientName || undefined}
          >
            <input
              id={`${ids}-client`}
              ref={remember("clientName")}
              value={clientName}
              placeholder={m["web.newProject.clientNamePlaceholder"]()}
              onChange={(event) => setClientName(event.target.value)}
              maxLength={100}
              autoComplete="off"
              aria-invalid={problems.clientName || refused.clientName ? true : undefined}
              aria-describedby={described("clientName", `${ids}-client-hint`)}
            />
          </div>
          <div
            className="np-input"
            data-invalid={problems.clientEmail || refused.clientEmail || undefined}
          >
            <input
              ref={remember("clientEmail")}
              type="email"
              aria-label={m["web.newProject.clientEmail"]()}
              value={clientEmail}
              placeholder={m["web.newProject.clientEmailPlaceholder"]()}
              onChange={(event) => setClientEmail(event.target.value)}
              maxLength={254}
              autoComplete="off"
              aria-invalid={problems.clientEmail || refused.clientEmail ? true : undefined}
              aria-describedby={described("clientEmail", `${ids}-client-hint`)}
            />
          </div>
        </div>
        {problems.clientName || refused.clientName ? (
          <span id={`${ids}-clientName-error`} className="np-error" role="alert">
            {m["web.newProject.errorClientName"]()}
          </span>
        ) : null}
        {problems.clientEmail || refused.clientEmail ? (
          <span id={`${ids}-clientEmail-error`} className="np-error" role="alert">
            {m["web.newProject.errorClientEmail"]()}
          </span>
        ) : null}
        <span id={`${ids}-client-hint`} className="np-hint">
          {m["web.newProject.clientHint"]()}
        </span>
      </div>

      <fieldset className="np-fieldset">
        <legend className="np-label np-legend">
          {m[local ? "web.newProject.repositoryLocal" : "web.newProject.repository"]()}
        </legend>
        {github && !canCreate ? (
          <div className="np-connect">
            <p className="np-hint">{m["web.newProject.connectGithub"]()}</p>
            <InstallGithubButton configured={github.configured} />
          </div>
        ) : (
          <>
            <label className="np-radio">
              <input
                type="radio"
                name={`${ids}-mode`}
                checked={mode === "create"}
                onChange={() => setMode("create")}
              />
              <Icon
                name={mode === "create" ? "radio_button_checked" : "radio_button_unchecked"}
                size={20}
                className="np-radio__icon"
              />
              <span>
                {m["web.newProject.repositoryCreate"]()}{" "}
                <span className="np-mono">{`${owner}/${repositoryNameOf(name)}`}</span>
              </span>
            </label>
            <label className="np-radio">
              <input
                type="radio"
                name={`${ids}-mode`}
                checked={mode === "link"}
                onChange={() => setMode("link")}
              />
              <Icon
                name={mode === "link" ? "radio_button_checked" : "radio_button_unchecked"}
                size={20}
                className="np-radio__icon"
              />
              <span>{m["web.newProject.repositoryLink"]()}</span>
            </label>
          </>
        )}
        {mode === "link" && github?.mode === "local" ? (
          <div className="np-pair">
            <div className="np-input" data-invalid={problems.repoOwner || undefined}>
              <input
                ref={remember("repoOwner")}
                aria-label={m["web.newProject.repositoryOwner"]()}
                placeholder={m["web.newProject.repositoryOwner"]()}
                value={linkOwner}
                onChange={(event) => setLinkOwner(event.target.value)}
                autoComplete="off"
                aria-invalid={problems.repoOwner || undefined}
              />
            </div>
            <div className="np-input" data-invalid={problems.repoName || undefined}>
              <input
                ref={remember("repoName")}
                aria-label={m["web.newProject.repositoryName"]()}
                placeholder={m["web.newProject.repositoryName"]()}
                value={linkName}
                onChange={(event) => setLinkName(event.target.value)}
                autoComplete="off"
                aria-invalid={problems.repoName || undefined}
              />
            </div>
          </div>
        ) : null}
        {mode === "link" && github?.mode === "github" ? (
          <div className="np-input" data-invalid={problems.repoPick || undefined}>
            <select
              ref={remember("repoPick")}
              aria-label={m["web.newProject.repositoryPick"]()}
              value={picked}
              onChange={(event) => setPicked(event.target.value)}
              aria-invalid={problems.repoPick || undefined}
            >
              <option value="">
                {repos.isLoading
                  ? m["web.newProject.repositoryLoading"]()
                  : m["web.newProject.repositoryChoose"]()}
              </option>
              {repos.data?.map((repo) => (
                <option key={`${repo.owner}/${repo.name}`} value={`${repo.owner}/${repo.name}`}>
                  {m[
                    repo.private
                      ? "web.newProject.repositoryOptionPrivate"
                      : "web.newProject.repositoryOption"
                  ]({
                    owner: repo.owner,
                    name: repo.name,
                  })}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {problems.repoOwner || problems.repoName || problems.repoPick || refused.repository ? (
          <span className="np-error" role="alert">
            {problems.repoOwner || problems.repoName || problems.repoPick
              ? m["web.newProject.errorRepository"]()
              : refused.repository}
          </span>
        ) : null}
      </fieldset>

      {failure ? (
        <p className="np-error np-failure" role="alert">
          {failure}
        </p>
      ) : null}

      <div className="np-footer">
        <span className="np-foot">{m["web.newProject.team"]()}</span>
        <Button variant="quiet" className="np-action" onClick={onCancel}>
          {m["web.newProject.cancel"]()}
        </Button>
        <Button
          type="submit"
          variant="primary"
          className="np-action np-action--primary"
          disabled={pending || (github !== undefined && !canCreate && mode === "create")}
        >
          {m["web.newProject.submit"]()}
        </Button>
      </div>
    </form>
  );
}

function pickedRepo(repos: readonly GithubRepo[] | undefined, value: string) {
  return repos?.find((repo) => `${repo.owner}/${repo.name}` === value);
}
