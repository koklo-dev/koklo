import { GitProviderError } from "@koklo/domain";
import type { Gateway } from "../gateway.ts";
import type { Authenticator } from "./authentication.ts";

const OPERATION = "appSlug";

/**
 * URL identifier of the App, read through `GET /app` (App JWT) then kept for the lifetime of the
 * process: it does not change. A failure is not cached.
 */
export class AppSlug {
  readonly #gateway: Gateway;
  readonly #authenticator: Authenticator;
  #slug: string | undefined;

  constructor(gateway: Gateway, authenticator: Authenticator) {
    this.#gateway = gateway;
    this.#authenticator = authenticator;
  }

  async read(): Promise<string> {
    this.#slug ??= await this.#fetch();
    return this.#slug;
  }

  #fetch(): Promise<string> {
    const operation = { operation: OPERATION, resource: "app", identifier: "app" };
    return this.#gateway.anonymous(
      operation,
      { kind: "installation", refreshable: false },
      async (octokit) => {
        const jwt = await this.#authenticator.appJwt(octokit);
        const response = await octokit.request("GET /app", {
          headers: { authorization: `bearer ${jwt}` },
        });
        const slug = (response.data as { slug?: unknown }).slug;
        if (typeof slug !== "string" || slug === "") throw new GitProviderError(OPERATION);
        return slug;
      },
    );
  }
}
