import type { KokloMessage, KokloSuggestion } from "@koklo/contract";
import type { KokloPanelApi } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";

const listConversations = vi.fn();
const listMessages = vi.fn();
const callOperation = vi.fn();
vi.mock("../lib/api.ts", () => ({
  client: { koklo: { listConversations, listMessages } },
  callOperation,
  browserTimeZone: () => "UTC",
}));
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useShell: () => ({ openApp: () => undefined }),
}));

const { KokloChat, contextOf } = await import("./koklo-chat.tsx");

const PROJECT = "11111111-1111-4111-8111-111111111111";
const CONVERSATION = "00000000-0000-4000-8000-000000000001";
const SHOW = "Show the idea’s sentence";
const ACCEPT = "Accept the 7";
const ACCEPT_SENTENCE = "Accepts every feature Koklo proposed that is still to review in one group";

/** Koklo beside the Review, open on a group (KO-505). */
const panel: KokloPanelApi = {
  mode: "beside",
  expanded: false,
  projectId: PROJECT,
  context: {
    app: "review",
    appTitle: "Review",
    route: "/deliverable/functional/group/reservation?page=2",
    page: "Booking a slot",
    subject: { deliverable: "functional", group: "reservation" },
  },
};

const suggestions: KokloSuggestion[] = [
  { label: SHOW, say: SHOW, operation: null },
  {
    label: ACCEPT,
    say: null,
    operation: {
      id: "functional.acceptGroup",
      summary: `${ACCEPT_SENTENCE}. They count as accepted.`,
      effect: "write",
      input: { projectId: PROJECT, group: "reservation" },
    },
  },
];

const answer = (): KokloMessage => ({
  id: "m2",
  role: "assistant",
  text: "Each one comes from a sentence of the published idea.",
  redacted: false,
  createdAt: new Date().toISOString(),
  parts: [
    { type: "text", text: "Each one comes from a sentence of the published idea." },
    {
      type: "tool-koklo_suggest",
      toolCallId: "t1",
      state: "output-available",
      input: {},
      output: { status: "done", output: { suggestions, dropped: 0 }, summary: "Offers…" },
    },
  ],
});

function sse(text: string) {
  const events = [
    { type: "start" },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: text },
    { type: "text-end", id: "t" },
    { type: "finish" },
  ];
  const body = `${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")}data: [DONE]\n\n`;
  return new Response(body, {
    headers: { "content-type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1" },
  });
}

function draw() {
  return render(
    <LocaleProvider locale="en">
      <FormatProvider locale="en" timeZone="UTC">
        <QueryClientProvider client={new QueryClient()}>
          <KokloChat
            panel={panel}
            projectId={PROJECT}
            version="0.1.0"
            show={{ id: CONVERSATION, times: 1 }}
          />
        </QueryClientProvider>
      </FormatProvider>
    </LocaleProvider>,
  );
}

beforeEach(() => {
  listConversations.mockReset();
  listMessages.mockReset();
  callOperation.mockReset();
  listConversations.mockResolvedValue({ conversations: [], nextBefore: null });
  listMessages.mockResolvedValue({ messages: [answer()] });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Koklo beside the Review knows what it shows (KO-505)", () => {
  it("sends the ids the window published, and the route without the list's page", () => {
    expect(contextOf(panel, "0.1.0")).toEqual({
      app: "review",
      route: "/deliverable/functional/group/reservation",
      page: "Booking a slot",
      version: "0.1.0",
      subject: { deliverable: "functional", group: "reservation" },
    });
  });

  it("leaves out a subject id the server would refuse", () => {
    const odd = { ...panel, context: { ...panel.context, subject: { group: "<b>", Bad: "x" } } };
    expect(contextOf(odd, undefined)).not.toHaveProperty("subject");
  });
});

describe("Koklo's suggestions under its answer (KO-505)", () => {
  it("sends a reply chip's words as the person's next message", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)));
        return sse("Here it is.");
      }),
    );
    draw();
    const chips = await screen.findByRole("list", { name: "Koklo's suggestions" });
    fireEvent.click(within(chips).getByRole("button", { name: SHOW }));
    await waitFor(() => expect(bodies[0]?.message).toBe(SHOW));
    expect(bodies[0]?.context).toMatchObject({ subject: { group: "reservation" } });
    expect(callOperation).not.toHaveBeenCalled();
  });

  it("prepares a change as a confirmation card, run only with the person's click", async () => {
    callOperation.mockResolvedValue({ group: "Booking a slot", accepted: 7 });
    draw();
    fireEvent.click(await screen.findByRole("button", { name: ACCEPT }));
    const card = await screen.findByRole("article", { name: ACCEPT_SENTENCE });
    expect(card.textContent).not.toContain(PROJECT);
    // Pressing the chip ran nothing.
    expect(callOperation).not.toHaveBeenCalled();
    fireEvent.click(within(card).getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect(callOperation).toHaveBeenCalledWith("functional.acceptGroup", {
        projectId: PROJECT,
        group: "reservation",
      }),
    );
    expect(await within(card).findByText("Done")).toBeTruthy();
    expect(screen.queryByRole("button", { name: ACCEPT })).toBeNull();
  });

  it("runs nothing when the person cancels the card", async () => {
    draw();
    fireEvent.click(await screen.findByRole("button", { name: ACCEPT }));
    const card = await screen.findByRole("article", { name: ACCEPT_SENTENCE });
    fireEvent.click(within(card).getByRole("button", { name: "Cancel" }));
    expect(await within(card).findByText("Cancelled, nothing was done")).toBeTruthy();
    expect(callOperation).not.toHaveBeenCalled();
  });

  it("says why a prepared change was refused, and keeps the buttons", async () => {
    callOperation.mockRejectedValue({ data: { key: "web.koklo.preparedFailed", params: {} } });
    draw();
    fireEvent.click(await screen.findByRole("button", { name: ACCEPT }));
    const card = await screen.findByRole("article", { name: ACCEPT_SENTENCE });
    fireEvent.click(within(card).getByRole("button", { name: "Confirm" }));
    expect(await within(card).findByRole("alert")).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Confirm" })).toBeTruthy();
  });

  it("draws no chip under an older answer", async () => {
    listMessages.mockResolvedValue({
      messages: [
        answer(),
        {
          id: "m3",
          role: "user",
          text: "thanks",
          parts: [{ type: "text", text: "thanks" }],
          redacted: false,
          createdAt: "",
        },
      ],
    });
    draw();
    expect(await screen.findByText("thanks")).toBeTruthy();
    expect(screen.queryByRole("button", { name: ACCEPT })).toBeNull();
  });
});
