import { GitProviderError, type UserOwnerRole } from "@koklo/domain";
import { isRequestError } from "../errors-map.ts";
import type { Gateway } from "../gateway.ts";
import type { Request } from "./shared.ts";

const OPERATION = "getUserOwnerRole";
const NOT_FOUND = 404;

type Membership = { role?: unknown; state?: unknown };

/**
 * Link between the token's user and the owner of an installation. Personal account:
 * `GET /user`, `self` if the login is theirs (GitHub ignores case). Organization: `GET /user`
 * for the login, then `GET /orgs/{org}/memberships/{username}` (open to App user tokens,
 * organization permission Members: read; `GET /user/memberships/orgs/{org}` is not:
 * 403 "Resource not accessible by integration"); 404 = no link. A pending invitation or an unknown state proves nothing. Any other failure
 * (403 App blocked, 5xx, unreadable body) is a typed error: never a role granted by default.
 */
export function getUserOwnerRole(
  gw: Gateway,
  request: Request<"getUserOwnerRole">,
): Promise<UserOwnerRole> {
  const { auth, owner } = request;
  if (auth.kind !== "user") {
    return Promise.reject(
      new GitProviderError(OPERATION, "Un jeton utilisateur est requis pour lire un rôle."),
    );
  }
  const operation = { operation: OPERATION, resource: "membership", identifier: owner.login };
  return gw.withAuth(operation, auth, async (octokit) => {
    const { data: me } = await octokit.request("GET /user");
    const login = (me as { login?: unknown }).login;
    if (typeof login !== "string" || login === "") throw new GitProviderError(OPERATION);
    if (owner.kind === "user") return sameLogin(login, owner.login) ? "self" : "none";
    try {
      const { data } = await octokit.request("GET /orgs/{org}/memberships/{username}", {
        org: owner.login,
        username: login,
      });
      return roleOf(data as Membership);
    } catch (error) {
      if (isRequestError(error) && error.status === NOT_FOUND) return "none";
      throw error;
    }
  });
}

const sameLogin = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

function roleOf(membership: Membership): UserOwnerRole {
  if (typeof membership.role !== "string") throw new GitProviderError(OPERATION);
  if (membership.state !== "active") return "none";
  return membership.role === "admin" ? "admin" : "member";
}
