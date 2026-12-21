import { defineApp, defineModule, type Translate } from "@koklo/kit";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WindowsParams } from "../state/window-state.ts";
import type { ShellClientDesktop } from "../types.ts";
import { Shell } from "./shell.tsx";

/** A client's desktop (KO-306): one page where the host gives the words, her apps in the dock, no Settings tile. */

const TEXTS: Record<string, string> = {
  "idea.title": "Your project",
  "idea.stage": "After the idea",
  "idea.purpose": "Here you read your project.",
  "idea.need": "Needs the idea first.",
  "settings.title": "My account",
};
const translate: Translate = (key) => (typeof key === "string" ? (TEXTS[key] ?? key) : key.key);
const screenOf = (text: string) => () => Promise.resolve({ default: () => <p>{text}</p> });

const app = (id: string, options: { page: "journey" | "hidden"; waits?: boolean }) =>
  defineModule({
    id,
    name: id,
    color: "#2563eb",
    spaces: ["client"],
    permissions: [`${id}.read`],
    operations: [],
    ...(options.waits
      ? {
          availableWhen: {
            purpose: "idea.purpose",
            after: [{ event: "journey.validation", need: "idea.need", stage: "idea.stage" }],
          },
        }
      : {}),
    apps: [
      defineApp({
        id,
        title: id === "settings" ? "settings.title" : "idea.title",
        icon: "menu_book",
        permission: `${id}.read`,
        routes: [{ path: "/", load: screenOf(`${id} window`) }],
        sidebar: [],
        desktop: { page: options.page },
      }),
    ],
  });

const clientDesktop: ShellClientDesktop = {
  greeting: "Hello Marie",
  lead: "Awa and Koklo are writing your idea.",
  label: "Your project",
  contact: { name: "Awa Diallo", detail: "Your contact · Atelier Lumière" },
  journey: {
    label: "Steps",
    current: 1,
    steps: ["Idea", "Preparation", "Validation"].map((label) => ({ id: label, label })),
  },
  waiting: {
    title: "Waiting for you",
    items: [{ id: "a", app: "idea", title: "Read the idea", action: "Read" }],
    emptyTitle: "Nothing",
    emptyText: "Later.",
  },
};

function Harness(props: { desktop?: ShellClientDesktop; waits?: boolean }) {
  const [windows, setWindows] = useState<WindowsParams>({});
  return (
    <Shell
      locale="en"
      modules={[
        app("idea", { page: "journey" }),
        app("later", { page: "journey", waits: true }),
        app("settings", { page: "hidden" }),
      ]}
      translate={translate}
      happened={() => false}
      windows={windows}
      onWindowsChange={setWindows}
      personId="marie"
      storage={null}
      settingsApp="settings"
      appStatus={{}}
      {...(props.desktop ? { clientDesktop: props.desktop } : {})}
    />
  );
}

afterEach(cleanup);

describe("a client's desktop in the shell", () => {
  it("is a single page without page dots, led by her project and the steps", () => {
    render(<Harness desktop={clientDesktop} />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(document.querySelectorAll(".ko-shell-page")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Hello Marie" })).toBeTruthy();
    const steps = within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
    expect(steps.map((step) => step.getAttribute("aria-current"))).toEqual([null, "step", null]);
  });

  it("tells a screen reader which steps are done and which are to come, not only by colour", () => {
    render(<Harness desktop={clientDesktop} />);
    const steps = within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringMatching(/Idea, done/),
      expect.stringMatching(/Preparation$/),
      expect.stringMatching(/Validation, to come/),
    ]);
  });

  it("keeps Settings out of the dock, and her apps in it", () => {
    render(<Harness desktop={clientDesktop} />);
    const dock = screen.getByRole("navigation", { name: "Dock" });
    const labels = within(dock)
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label"));
    expect(labels).not.toContain("My account");
    expect(labels.filter((label) => label === "Your project")).toHaveLength(2);
  });

  it("opens an app from the card of what waits for her", async () => {
    render(<Harness desktop={clientDesktop} />);
    fireEvent.click(screen.getByRole("button", { name: /Read the idea/ }));
    expect(await screen.findByText("idea window")).toBeTruthy();
  });

  it("says nothing waits, in the host's words, when the card is empty", () => {
    render(
      <Harness desktop={{ ...clientDesktop, waiting: { ...clientDesktop.waiting, items: [] } }} />,
    );
    expect(screen.getByText("Nothing")).toBeTruthy();
    expect(screen.getByText("Later.")).toBeTruthy();
  });

  it("shows the team's pages and dock tiles as before when no client desktop is given", () => {
    render(<Harness />);
    expect(screen.queryByRole("heading", { level: 1, name: "Hello Marie" })).toBeNull();
    // Settings is the last tile of the team's dock.
    const dock = screen.getByRole("navigation", { name: "Dock" });
    expect(within(dock).getByRole("button", { name: "My account" })).toBeTruthy();
  });
});
