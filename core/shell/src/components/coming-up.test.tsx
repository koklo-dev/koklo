import {
  type AnyModule,
  type AvailabilityStep,
  defineApp,
  defineModule,
  type Translate,
} from "@koklo/kit";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WindowsParams } from "../state/window-state.ts";
import { Shell } from "./shell.tsx";

const TEXTS: Record<string, string> = {
  "idea.app.title": "Idea",
  "versions.app.title": "Versions",
  "tickets.app.title": "Tickets",
  "tickets.sprints": "Sprints",
  "tickets.comingUp.purpose": "Here, the signed version becomes tickets and sprints.",
  "idea.comingUp.need": "The idea needs to be framed first.",
  "idea.comingUp.stage": "After the idea",
  "idea.comingUp.action": "Open Idea",
  "versions.comingUp.need": "Marie needs to sign the version first.",
  "versions.comingUp.stage": "After sign-off",
  "versions.comingUp.action": "Open Versions",
};
const translate: Translate = (key) => (typeof key === "string" ? (TEXTS[key] ?? key) : key.key);

const screenOf = (text: string) => () => Promise.resolve({ default: () => <p>{text}</p> });

const step = (module: string, event: string): AvailabilityStep => ({
  event,
  need: `${module}.comingUp.need`,
  stage: `${module}.comingUp.stage`,
  unlockedBy: module,
  action: `${module}.comingUp.action`,
});

function moduleOf(id: string, order: number, more: Partial<AnyModule> = {}): AnyModule {
  return {
    ...defineModule({
      id,
      name: id,
      color: "#e8590c",
      spaces: ["product"],
      permissions: [`${id}.read`],
      operations: [],
      apps: [
        defineApp({
          id,
          title: `${id}.app.title`,
          icon: "confirmation_number",
          permission: `${id}.read`,
          routes: [{ path: "/", load: screenOf(`${id} screen`) }],
          sidebar: [{ id: "sprints", label: "tickets.sprints", icon: "list", route: "/" }],
          desktop: { page: "journey", order },
        }),
      ],
    }),
    ...more,
  };
}

const modules = [
  moduleOf("idea", 1),
  moduleOf("versions", 2),
  moduleOf("tickets", 3, {
    availableWhen: {
      purpose: "tickets.comingUp.purpose",
      after: [step("idea", "idea.published"), step("versions", "versions.signed")],
    },
  }),
];

function renderShell(happened: readonly string[] | undefined, windows: WindowsParams) {
  const onWindowsChange = vi.fn();
  render(
    <Shell
      locale="en"
      modules={modules}
      translate={translate}
      {...(happened ? { happened: (event: string) => happened.includes(event) } : {})}
      windows={windows}
      onWindowsChange={onWindowsChange}
      personId="awa"
      storage={null}
    />,
  );
  return { onWindowsChange };
}

describe("an app opened before its stage (KO-012)", () => {
  it("shows the coming-up screen of Tickets, with a button to Idea, in a project without a published idea", () => {
    const { onWindowsChange } = renderShell([], { w: "tickets", f: "tickets" });
    const window = screen.getByRole("region", { name: "Tickets" });
    const comingUp = window.querySelector(".ko-shell-coming-up") as HTMLElement;
    expect(within(comingUp).getByRole("heading", { name: "Tickets" })).toBeTruthy();
    expect(
      within(window).getByText("Here, the signed version becomes tickets and sprints."),
    ).toBeTruthy();
    expect(within(window).getByText("The idea needs to be framed first.")).toBeTruthy();
    expect(within(window).queryByText("tickets screen")).toBeNull();

    const bar = screen.getByRole("navigation", { name: "In Tickets" });
    expect(within(bar).getByText("After the idea")).toBeTruthy();
    const sections = within(bar).getAllByRole("button");
    expect(sections).toHaveLength(1);
    expect(sections[0]?.textContent).toContain("Home");
    expect(sections[0]?.getAttribute("aria-current")).toBe("page");

    fireEvent.click(within(window).getByRole("button", { name: "Open Idea" }));
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: "tickets,idea", f: "idea" });
  });

  it("points to the next step once the first one is done", () => {
    renderShell(["idea.published"], { w: "tickets", f: "tickets" });
    expect(screen.getByText("Marie needs to sign the version first.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Versions" })).toBeTruthy();
  });

  it("opens the app itself once every step happened", async () => {
    renderShell(["idea.published", "versions.signed"], { w: "tickets", f: "tickets" });
    expect(await screen.findByText("tickets screen")).toBeTruthy();
  });

  it("opens the app itself when the host gives no project events", async () => {
    renderShell(undefined, { w: "tickets", f: "tickets" });
    expect(await screen.findByText("tickets screen")).toBeTruthy();
  });

  it("shows no button when no app unlocks the step (the organization's apps, KO-105)", () => {
    const release: AvailabilityStep = {
      event: "tickets.shipped",
      need: "idea.comingUp.need",
      stage: "idea.comingUp.stage",
    };
    render(
      <Shell
        locale="en"
        modules={[
          moduleOf("tickets", 1, {
            availableWhen: { purpose: "tickets.comingUp.purpose", after: [release] },
          }),
        ]}
        translate={translate}
        happened={() => false}
        windows={{ w: "tickets", f: "tickets" }}
        onWindowsChange={vi.fn()}
        personId="awa"
        storage={null}
      />,
    );
    const window = screen.getByRole("region", { name: "Tickets" });
    expect(within(window).getByText("The idea needs to be framed first.")).toBeTruthy();
    const comingUp = window.querySelector(".ko-shell-coming-up") as HTMLElement;
    expect(within(comingUp).queryByRole("button")).toBeNull();
    // Nothing in a project fills such an app: it does not promise to "fill up as the project goes".
    expect(within(comingUp).queryByText(/fill up as the project goes/)).toBeNull();
  });

  it("says the app fills up as the project goes only when a step of the project unlocks it", () => {
    renderShell([], { w: "tickets", f: "tickets" });
    const comingUp = document.querySelector(".ko-shell-coming-up") as HTMLElement;
    expect(within(comingUp).getByText(/fill up as the project goes/)).toBeTruthy();
  });

  it("never shows a padlock", () => {
    renderShell([], { w: "tickets", f: "tickets" });
    const icons = [...document.querySelectorAll(".ko-icon, .material-symbols-rounded")].map(
      (icon) => icon.textContent?.trim(),
    );
    expect(icons.length).toBeGreaterThan(0);
    expect(icons.some((name) => name === "lock" || name?.startsWith("lock_"))).toBe(false);
  });
});
