import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { placeOf } from "../src/agents/authorizations.ts";
import { normalizedUserCode, pkceMatches, platformOf, tokenNameOf } from "../src/agents/oauth.ts";
import {
  allowedRedirect,
  clientOfDocument,
  clientResolver,
  isMetadataDocumentId,
  isPrivateAddress,
  redirectMatches,
  registeredClients,
  registrationOf,
} from "../src/agents/oauth-clients.ts";

/** The pure rules of Koklo's authorization server for the MCP door (KO-910). */
describe("the OAuth clients of the MCP door", () => {
  it("sends codes only to the agent's machine: loopback over http or its own scheme", () => {
    expect(allowedRedirect("http://localhost:53682/callback")).toBe(true);
    expect(allowedRedirect("http://127.0.0.1/cb")).toBe(true);
    expect(allowedRedirect("http://[::1]:8080/cb")).toBe(true);
    expect(allowedRedirect("cursor://anysphere.cursor-retrieval/oauth/callback")).toBe(true);
    expect(allowedRedirect("https://evil.example/cb")).toBe(false);
    expect(allowedRedirect("http://evil.example/cb")).toBe(false);
    expect(allowedRedirect("javascript:alert(1)")).toBe(false);
    expect(allowedRedirect("http://localhost/cb#frag")).toBe(false);
    expect(allowedRedirect("not a url")).toBe(false);
    expect(allowedRedirect(`http://localhost/${"a".repeat(600)}`)).toBe(false);
  });

  it("lets a loopback redirect change its port, nothing else", () => {
    const registered = ["http://127.0.0.1/cb", "cursor://x/cb"];
    expect(redirectMatches(registered, "http://127.0.0.1:4567/cb")).toBe(true);
    expect(redirectMatches(registered, "cursor://x/cb")).toBe(true);
    expect(redirectMatches(registered, "http://127.0.0.1:4567/other")).toBe(false);
    expect(redirectMatches(registered, "cursor://x/other")).toBe(false);
    expect(redirectMatches(registered, "::")).toBe(false);
    expect(redirectMatches(["::"], "http://127.0.0.1/cb")).toBe(false);
  });

  it("signs a registered client into its id, and refuses one changed", () => {
    const clients = registeredClients("secret");
    const id = clients.issue("Claude Code", ["http://localhost/cb"]);
    expect(clients.read(id)).toEqual({
      id,
      name: "Claude Code",
      redirectUris: ["http://localhost/cb"],
    });
    expect(clients.read(`${id}x`)).toBeUndefined();
    expect(registeredClients("other").read(id)).toBeUndefined();
    expect(clients.read("kc_abc")).toBeUndefined();
    expect(clients.read("kc_a.b.c")).toBeUndefined();
    expect(clients.read("nope")).toBeUndefined();
  });

  it("checks a registration", () => {
    expect(registrationOf(null)).toHaveProperty("error");
    expect(registrationOf({ redirect_uris: [] })).toHaveProperty("error");
    expect(
      registrationOf({
        redirect_uris: ["http://localhost/cb"],
        token_endpoint_auth_method: "client_secret_basic",
      }),
    ).toHaveProperty("error");
    expect(registrationOf({ redirect_uris: ["http://localhost/cb"] })).toEqual({
      name: "Agent",
      redirectUris: ["http://localhost/cb"],
    });
  });

  it("reads a client ID metadata document only for the address it describes", async () => {
    expect(isMetadataDocumentId("https://agent.example/client.json")).toBe(true);
    expect(isMetadataDocumentId("https://agent.example/")).toBe(false);
    expect(isMetadataDocumentId("http://agent.example/client.json")).toBe(false);
    expect(isMetadataDocumentId("nope")).toBe(false);
    const id = "https://agent.example/client.json";
    expect(
      clientOfDocument(id, { client_id: "https://other/x", client_name: "A", redirect_uris: [] }),
    ).toBeUndefined();
    expect(clientOfDocument(id, { client_id: id, redirect_uris: [] })).toBeUndefined();
    expect(clientOfDocument(id, null)).toBeUndefined();
    let fetched = 0;
    const resolve = clientResolver("secret", async () => {
      fetched += 1;
      return {
        client_id: id,
        client_name: "Codex",
        redirect_uris: ["http://127.0.0.1/cb", "https://web.example/cb"],
      };
    });
    expect(await resolve(id)).toEqual({ id, name: "Codex", redirectUris: ["http://127.0.0.1/cb"] });
    await resolve(id);
    expect(fetched).toBe(1);
    expect((await resolve("koklo-cli"))?.name).toBe("Koklo CLI");
    expect(await resolve("unknown")).toBeUndefined();
  });

  it("never fetches a private address", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "nope",
    ]) {
      expect(isPrivateAddress(address)).toBe(true);
    }
    expect(isPrivateAddress("93.184.216.34")).toBe(false);
    expect(isPrivateAddress("2606:4700::1111")).toBe(false);
  });
});

describe("the authorization's small rules", () => {
  it("reads a user code typed loosely", () => {
    expect(normalizedUserCode("wdjb mjht")).toBe("WDJB-MJHT");
    expect(normalizedUserCode("WDJB-MJH")).toBeUndefined();
    expect(normalizedUserCode("AEIO-UAEI")).toBeUndefined();
  });

  it("checks PKCE with S256", () => {
    const verifier = "v".repeat(43);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    expect(pkceMatches(verifier, challenge)).toBe(true);
    expect(pkceMatches("w".repeat(43), challenge)).toBe(false);
    expect(pkceMatches("short", "x")).toBe(false);
  });

  it("says the browser's system and the place of a time zone", () => {
    expect(platformOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)")).toBe("mac");
    expect(platformOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
    expect(platformOf("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
    expect(platformOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBeNull();
    expect(platformOf(undefined)).toBeNull();
    expect(platformOf("curl/8")).toBeNull();
    expect(placeOf("Europe/Paris")).toBe("Paris");
    expect(placeOf("America/New_York")).toBe("New York");
    expect(placeOf("UTC")).toBeNull();
    expect(placeOf(null)).toBeNull();
  });

  it("names a token after the product and the machine, then (2)", () => {
    const row = { client: "claude-code", clientName: "claude-code", machine: "Mac d’Awa" };
    expect(tokenNameOf(row, new Set())).toBe("Claude Code · Mac d’Awa");
    expect(tokenNameOf(row, new Set(["Claude Code · Mac d’Awa"]))).toBe(
      "Claude Code · Mac d’Awa (2)",
    );
    expect(
      tokenNameOf(row, new Set(["Claude Code · Mac d’Awa", "Claude Code · Mac d’Awa (2)"])),
    ).toBe("Claude Code · Mac d’Awa (3)");
    expect(tokenNameOf({ client: "other", clientName: "Zed", machine: null }, new Set())).toBe(
      "Zed",
    );
  });
});
