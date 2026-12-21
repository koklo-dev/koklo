// @vitest-environment jsdom

import { clientModulesOf, createTranslator, kitMessages } from "@koklo/kit";
import { type ModuleHost, Shell, type ShellNotification, type WindowsParams } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { idea } from "../koklo.module.ts";
import { ideaMessages } from "../src/messages.ts";

let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
}));

afterEach(cleanup);

window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

const translate = createTranslator([kitMessages, ideaMessages]).forLocale("fr");
const PAGES = ["besoin", "pour-qui", "objectifs"].map((id) => ({
  id,
  required: id === "besoin",
  status: "stable",
  contentMd: `Texte de ${id}.`,
  dismissed: false,
  version: 1,
}));

current = {
  projectId: "p1",
  call: async (operation: string) =>
    operation === "idea.get"
      ? {
          pages: PAGES,
          canWrite: false,
          canPublish: false,
          published: { version: 1, publishedAt: "2026-02-02T10:00:00.000Z" },
        }
      : { comments: [], agency: "Atelier Lumière", canComment: true, canReply: false },
  can: () => true,
  errorOf: () => undefined,
  proposalLabels: {},
  proposalErrorText: () => undefined,
} as unknown as ModuleHost;

const notice: ShellNotification = {
  id: "n1",
  app: "idea",
  path: "/pour-qui",
  title: "Awa Diallo vous a répondu sur Pour qui",
  createdAt: "2026-02-03T14:00:00.000Z",
  unread: true,
};

function Client() {
  const [windows, setWindows] = useState<WindowsParams>({});
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <Shell
        locale="fr"
        modules={clientModulesOf([idea])}
        translate={translate}
        windows={windows}
        onWindowsChange={setWindows}
        personId="marie"
        storage={null}
        settingsApp="settings"
        notifications={{
          items: [notice],
          unread: 1,
          onRead: vi.fn(),
          onMarkAllRead: vi.fn(),
        }}
      />
    </FormatProvider>
  );
}

describe("the bell on the client's desktop (KO-307)", () => {
  it("opens her Idea view on the page the notification is about", async () => {
    render(<Client />);
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    const panel = await screen.findByText(notice.title);
    fireEvent.click(within(panel.closest("li") ?? document.body).getByRole("button"));
    expect(await screen.findByRole("heading", { level: 1, name: "Pour qui" })).toBeTruthy();
    expect(screen.getByText("Texte de pour-qui.")).toBeTruthy();
    expect(screen.queryByText("Texte de besoin.")).toBeNull();
  });
});
