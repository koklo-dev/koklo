import type { Page } from "@playwright/test";

export const PROJECT_ID = "44b71fe3-b0ee-489c-a505-3f4fe2f5f2e8";

/** What the API answers, by oRPC procedure path: a signed-in owner with one project and no features yet. */
const answers: Record<string, unknown> = {
  "me/get": {
    user: { id: "user-1", name: "josias-koffi", email: "josias@example.com", image: null },
    organizations: [
      {
        id: "org-1",
        name: "Koklo",
        slug: "koklo",
        logo: null,
        logoColor: null,
        role: "owner",
        projectCount: 0,
        lastOpenedAt: null,
        hasAiKey: true,
      },
    ],
    activeOrganizationId: "org-1",
    preferences: { locale: null, timeZone: null, timeZoneAutomatic: true, formatRegion: null },
  },
  "desktop/get": { kind: "team", agency: null, spaces: [], projects: [] },
  "projects/list": [
    {
      id: PROJECT_ID,
      name: "Koklo spec",
      repoOwner: "koklo-dev",
      repoName: "spec",
      branch: "main",
      description: null,
      contentLocale: "en",
      color: "#5b3fd9",
      version: "0.1.0",
      stage: "framing",
    },
  ],
  "projects/get": {
    id: PROJECT_ID,
    name: "Koklo spec",
    repoOwner: "koklo-dev",
    repoName: "spec",
    branch: "main",
    description: "Specs written with Koklo",
    contentLocale: "en",
    color: "#5b3fd9",
    version: "0.1.0",
    stage: "framing",
  },
  "projects/people": {
    agency: [
      { id: "user-1", name: "josias-koffi", role: "owner" },
      { id: "user-2", name: "Moussa Keita", role: "dev" },
    ],
    clients: [],
  },
  "functional/listEntities": { items: [], lastChangeId: 0 },
  "sync/status": {
    status: "idle",
    pending: 0,
    conflicts: 0,
    committedSha: null,
    lastError: null,
    retryAt: null,
    repo: { owner: "koklo-dev", name: "spec", branch: "main" },
  },
  "conflicts/list": [],
  "notifications/list": { items: [], unread: 0, hasMore: false },
};

export interface MockOptions {
  /** Answers that replace the defaults, by procedure path (`me/get`, `notifications/list`). */
  readonly answers?: Readonly<Record<string, unknown>>;
  /** Server-sent events written on `/events` when the page opens it, e.g. `notification.created`. */
  readonly events?: readonly { readonly type: string; readonly [field: string]: unknown }[];
}

/** One server-sent event; `retry` keeps the browser from reconnecting, and replaying them, during a test. */
const sse = (event: { readonly type: string }) =>
  `retry: 600000\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

/** Answers the API calls in the page, so the production build runs without a server or a database. */
export async function mockApi(page: Page, options: MockOptions = {}): Promise<void> {
  const served = { ...answers, ...options.answers };
  await page.route("**/rpc/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/rpc\//, "");
    const body = served[path];
    if (body === undefined) {
      const error = { defined: false, code: "NOT_FOUND", status: 404, message: path };
      return route.fulfill({ status: 404, json: { json: error } });
    }
    return route.fulfill({ json: { json: body, meta: [] } });
  });
  // The health check the screen asks while the connection is lost (KO-028).
  await page.route("**/api/health", (route) => route.fulfill({ json: { ok: true } }));
  await page.route("**/events?**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: (options.events ?? []).map(sse).join(""),
    }),
  );
}

const CLIENT_SPACE_ID = "0b0d6a2e-6a45-4f4a-9a3e-5f1e0f6d8a11";

/** What `desktop/get` answers for a client of the agency: her Client space, its modules and her one shared project. */
export const CLIENT_DESKTOP = {
  kind: "client",
  agency: "Atelier Lumière",
  spaces: [{ id: CLIENT_SPACE_ID, name: "Salon Lumière", modules: ["idea"] }],
  projects: [
    {
      id: PROJECT_ID,
      spaceId: CLIENT_SPACE_ID,
      stage: "idea",
      versionHanded: false,
      ideaPublishedAt: null,
      contact: { name: "Awa Diallo" },
    },
  ],
} as const;
