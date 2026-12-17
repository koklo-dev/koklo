import { operationErrorOf } from "@koklo/contract/client";
import { ORPCError } from "@orpc/client";

/** The form's fields that a refusal of `projects.create` can be about. */
export type FormField = "name" | "idea" | "clientName" | "clientEmail" | "repository";

/** What the server said, by field: a text for the person under each one it is about. */
export type ServerProblems = Partial<Record<FormField, string>>;

const FIELD_OF_FIRST_PATH: Record<string, FormField> = {
  name: "name",
  description: "idea",
  repository: "repository",
};

/** The field a refused path is about (`client.email`, `repository.repoName`...). */
function fieldOf(path: string): FormField | undefined {
  const [first, second] = path.split(".");
  if (first === "client") return second === "email" ? "clientEmail" : "clientName";
  return first ? FIELD_OF_FIRST_PATH[first] : undefined;
}

/**
 * The server's refusal of a new project, field by field (the API checks everything again): a refused input lands on
 * the field its path names, and a repository the organization cannot use lands on the repository choice. `texts` gives
 * the words of each field and `translate` those of a Kit error. Nothing mapped means a failure the form cannot place
 * (the network, a server error): the caller keeps its general message.
 */
export function serverProblemsOf(
  error: unknown,
  texts: Record<FormField, string>,
  translate: (error: unknown) => string,
): ServerProblems {
  if (!(error instanceof ORPCError)) return {};
  const key = operationErrorOf(error)?.key;
  if (key === "kit.error.repositoryAlreadyLinked" || key === "kit.error.repositoryNotUsable") {
    return { repository: translate(error) };
  }
  if (key !== "kit.error.invalidInput") return {};
  const fields = operationErrorOf(error)?.params.fields;
  const found: ServerProblems = {};
  for (const path of typeof fields === "string" ? fields.split(",") : []) {
    const field = fieldOf(path);
    if (field && found[field] === undefined) found[field] = texts[field];
  }
  return found;
}
