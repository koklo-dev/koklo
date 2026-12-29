import type { Release, Tag } from "@koklo/domain";
import { WRITE } from "../client.ts";
import { isRequestError } from "../errors-map.ts";
import type { Gateway } from "../gateway.ts";
import { type Request, repoId, resolveCommitSha, target } from "./shared.ts";

const NOT_FOUND = 404;

type ApiRef = { ref: string; object: { type: string; sha: string } };

/**
 * An annotated tag (KO-606): the tag object (message, tagger), then `refs/tags/{name}` on it, never forced. A name
 * already taken answers 422 "Reference already exists": a `GitConflictError` `exists`.
 */
export function createAnnotatedTag(
  gw: Gateway,
  request: Request<"createTag"> & { message: string },
): Promise<Tag> {
  const { auth, repo, ref, name, message, tagger } = request;
  const description = {
    operation: "createTag",
    resource: "ref",
    identifier: `${repoId(repo)}: ${ref} -> ${name}`,
  };
  return gw.withAuth(description, auth, async (octokit) => {
    const commitSha = await resolveCommitSha(octokit, repo, ref);
    const tag = await octokit.rest.git.createTag({
      ...target(repo),
      tag: name,
      message,
      object: commitSha,
      type: "commit",
      ...(tagger ? { tagger: { ...tagger, date: gw.now().toISOString() } } : {}),
      ...WRITE,
    });
    await octokit.rest.git.createRef({
      ...target(repo),
      ref: `refs/tags/${name}`,
      sha: tag.data.sha,
      ...WRITE,
    });
    return { name, sha: commitSha };
  });
}

/**
 * The tags starting with `prefix` (`GET /git/matching-refs/tags/{prefix}`), an annotated one followed to its commit
 * (`GET /git/tags/{sha}`). No tag answers an empty list.
 */
export function listTags(gw: Gateway, request: Request<"listTags">): Promise<readonly Tag[]> {
  const { auth, repo, prefix } = request;
  const operation = {
    operation: "listTags",
    resource: "ref",
    identifier: `${repoId(repo)}: tags/${prefix}`,
  };
  return gw.withAuth(operation, auth, async (octokit) => {
    const response = await octokit.request("GET /repos/{owner}/{repo}/git/matching-refs/{+ref}", {
      ...target(repo),
      ref: `tags/${prefix}`,
    });
    const tags: Tag[] = [];
    for (const item of response.data as ApiRef[]) {
      const name = item.ref.replace(/^refs\/tags\//, "");
      if (item.object.type !== "tag") {
        tags.push({ name, sha: item.object.sha });
        continue;
      }
      const annotated = await octokit.rest.git.getTag({
        ...target(repo),
        tag_sha: item.object.sha,
      });
      tags.push({ name, sha: annotated.data.object.sha });
    }
    return tags.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  });
}

/**
 * The release of a tag: the one GitHub already has (`GET /releases/tags/{tag}`), else a new one, published, on the
 * existing tag.
 */
export function createRelease(gw: Gateway, request: Request<"createRelease">): Promise<Release> {
  const { auth, repo, tag, name, body } = request;
  const operation = {
    operation: "createRelease",
    resource: "release",
    identifier: `${repoId(repo)}@${tag}`,
  };
  return gw.withAuth(operation, auth, async (octokit) => {
    try {
      const found = await octokit.rest.repos.getReleaseByTag({ ...target(repo), tag });
      return { id: String(found.data.id), tag, htmlUrl: found.data.html_url };
    } catch (error) {
      if (!isRequestError(error) || error.status !== NOT_FOUND) throw error;
    }
    const made = await octokit.rest.repos.createRelease({
      ...target(repo),
      tag_name: tag,
      name,
      body,
      draft: false,
      prerelease: false,
      ...WRITE,
    });
    return { id: String(made.data.id), tag, htmlUrl: made.data.html_url };
  });
}
