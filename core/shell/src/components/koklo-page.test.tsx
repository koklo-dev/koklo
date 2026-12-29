import { defineApp, defineModule, type Translate } from "@koklo/kit";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { KeyValueStorage } from "../state/placement-storage.ts";
import type { WindowsParams } from "../state/window-state.ts";
import type { KokloPanelApi } from "../types.ts";
import { Shell } from "./shell.tsx";
import { useKokloPage } from "./window-koklo.tsx";

const TEXTS: Record<string, string> = {
  "review.app.title": "Review",
  "review.sidebar.home": "Home",
  "review.sidebar.other": "Other",
};
const translate: Translate = (key) => (typeof key === "string" ? (TEXTS[key] ?? key) : key.key);
const GROUP_TITLE = "Booking a slot";
const SUBJECT = { deliverable: "functional", group: "reservation" };

/** A screen that tells Koklo what it shows (KO-505). */
function GroupScreen() {
  useKokloPage({ title: GROUP_TITLE, subject: SUBJECT });
  return <p data-testid="group">{GROUP_TITLE}</p>;
}
/** A screen that tells nothing more than its route. */
function PlainScreen() {
  return <p data-testid="plain" />;
}

const review = defineModule({
  id: "review",
  name: "review",
  color: "#2563eb",
  spaces: ["product"],
  permissions: ["review.read"],
  operations: [],
  apps: [
    defineApp({
      id: "review",
      title: "review.app.title",
      icon: "rate_review",
      permission: "review.read",
      routes: [
        { path: "/", load: () => Promise.resolve({ default: GroupScreen }) },
        { path: "/other", load: () => Promise.resolve({ default: PlainScreen }) },
      ],
      sidebar: [
        { id: "home", label: "review.sidebar.home", icon: "home", route: "/" },
        { id: "other", label: "review.sidebar.other", icon: "flag", route: "/other" },
      ],
      desktop: { page: "journey", order: 1 },
    }),
  ],
});

function memoryStorage(): KeyValueStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

function renderShell() {
  let windows: WindowsParams = { w: "review", f: "review" };
  const calls: KokloPanelApi[] = [];
  render(
    <Shell
      locale="en"
      modules={[review]}
      translate={translate}
      personId="awa"
      storage={memoryStorage()}
      koklo={(api) => {
        calls.push(api);
        return <p data-testid="conversation" />;
      }}
      windows={windows}
      onWindowsChange={(next) => {
        windows = next;
      }}
    />,
  );
  return { last: () => calls.at(-1) as KokloPanelApi };
}

const win = () => screen.getByRole("region", { name: "Review" });

beforeEach(() => {
  window.innerWidth = 1024;
  window.innerHeight = 768;
});
afterEach(cleanup);

describe("a window tells Koklo what its page shows (KO-505)", () => {
  it("gives Koklo beside it the page's title and the ids of what it shows", async () => {
    const { last } = renderShell();
    await screen.findByTestId("group");
    fireEvent.click(within(win()).getByRole("button", { name: /Koklo alongside/ }));
    expect(last().mode).toBe("beside");
    expect(last().context).toMatchObject({
      app: "review",
      route: "/",
      page: GROUP_TITLE,
      subject: SUBJECT,
    });
  });

  it("takes it back when the screen leaves: the sidebar's entry is the page again", async () => {
    const { last } = renderShell();
    await screen.findByTestId("group");
    fireEvent.click(within(win()).getByRole("button", { name: "Other" }));
    await screen.findByTestId("plain");
    fireEvent.click(within(win()).getByRole("button", { name: /Koklo alongside/ }));
    expect(last().context.page).toBe("Other");
    expect(last().context.subject).toBeUndefined();
  });
});
