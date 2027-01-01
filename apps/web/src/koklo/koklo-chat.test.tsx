import type { KokloConversation } from "@koklo/contract";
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

// The panel is drawn inside the shell; only what Koklo's offers open is needed of it here.
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useShell: () => ({ openApp: () => undefined }),
}));

const { KokloChat, contextOf } = await import("./koklo-chat.tsx");

const PROJECT = "11111111-1111-4111-8111-111111111111";
const panel = (
  expanded: boolean,
  page: string | null = "Pour qui",
  mode: KokloPanelApi["mode"] = expanded ? "expanded" : "panel",
) =>
  ({
    mode,
    expanded,
    projectId: PROJECT,
    context: { app: "idea", appTitle: "Idée", route: "/pour-qui", page },
  }) as const;

const conversation = (index: number): KokloConversation => ({
  id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  title: `Conversation ${index}`,
  context: { app: "idea", page: "Pour qui" },
  updatedAt: new Date(Date.UTC(2026, 2, 4, 10) - index * 60_000).toISOString(),
});

function draw(expanded: boolean, onChanged?: () => void) {
  return render(
    <LocaleProvider locale="en">
      <FormatProvider locale="en" timeZone="UTC">
        <QueryClientProvider
          client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
        >
          <KokloChat
            panel={panel(expanded)}
            projectId={PROJECT}
            version="0.1.0"
            onChanged={onChanged}
          />
        </QueryClientProvider>
      </FormatProvider>
    </LocaleProvider>,
  );
}

/** A streamed answer in the UI message protocol, as the route sends it. */
function sse(text: string, headers: Record<string, string> = {}) {
  const events = [
    { type: "start" },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: text },
    { type: "text-end", id: "t" },
    { type: "finish" },
  ];
  const body = `${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")}data: [DONE]\n\n`;
  return new Response(body, {
    headers: {
      "content-type": "text/event-stream",
      "x-vercel-ai-ui-message-stream": "v1",
      ...headers,
    },
  });
}

beforeEach(() => {
  listConversations.mockReset();
  listMessages.mockReset();
  callOperation.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Koklo's conversation (KO-206)", () => {
  it("tells the server where the person is, and nothing but what is open", () => {
    expect(contextOf(panel(false), "0.1.0")).toEqual({
      app: "idea",
      route: "/pour-qui",
      page: "Pour qui",
      version: "0.1.0",
    });
    expect(
      contextOf(
        { ...panel(false), context: { app: null, appTitle: null, route: null, page: null } },
        "0.1.0",
      ),
    ).toBeUndefined();
    // A route that is not plain is not sent.
    expect(
      contextOf(
        { ...panel(false), context: { app: "idea", appTitle: "x", route: "/a b?c", page: null } },
        undefined,
      ),
    ).toEqual({ app: "idea" });
  });

  it("sends the same context when Koklo stands beside the window (KO-209)", () => {
    expect(contextOf(panel(false, "Pour qui", "beside"), "0.1.0")).toEqual(
      contextOf(panel(false), "0.1.0"),
    );
  });

  it("shows 20 of 45 conversations, then 20 more with Plus ancien, then the last 5", async () => {
    const all = Array.from({ length: 45 }, (_, index) => conversation(index + 1));
    listConversations.mockImplementation(async ({ before }: { before?: string }) => {
      const from = before ? Number(before) : 0;
      const batch = all.slice(from, from + 20);
      return {
        conversations: batch,
        nextBefore: from + 20 < all.length ? String(from + 20) : null,
      };
    });
    draw(true);
    const nav = await screen.findByRole("navigation", { name: "Conversations with Koklo" });
    await waitFor(() =>
      expect(within(nav).getAllByRole("button", { name: /^Conversation / })).toHaveLength(20),
    );
    expect(within(nav).getByRole("button", { name: "New conversation" })).toBeTruthy();
    expect(within(nav).getByRole("heading", { name: "Earlier" })).toBeTruthy();
    fireEvent.click(within(nav).getByRole("button", { name: "Older" }));
    await waitFor(() =>
      expect(within(nav).getAllByRole("button", { name: /^Conversation / })).toHaveLength(40),
    );
    fireEvent.click(within(nav).getByRole("button", { name: "Older" }));
    await waitFor(() =>
      expect(within(nav).getAllByRole("button", { name: /^Conversation / })).toHaveLength(45),
    );
    expect(within(nav).queryByRole("button", { name: "Older" })).toBeNull();
    expect(listConversations).toHaveBeenCalledWith({ projectId: PROJECT, limit: 20 });
  });

  it("has no list in the panel, only the thread", () => {
    draw(false);
    expect(screen.queryByRole("navigation", { name: "Conversations with Koklo" })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Write to Koklo" })).toBeTruthy();
  });

  it("sends the message with the open page, streams the answer, and offers to rephrase the page", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
        return sse("I rephrased the page.", { "x-koklo-conversation": "c1" });
      }),
    );
    draw(false);
    fireEvent.click(screen.getByRole("button", { name: "Rephrase this page" }));
    expect(await screen.findByText("I rephrased the page.")).toBeTruthy();
    expect(calls[0]?.url).toBe("/api/koklo/chat");
    expect(calls[0]?.body).toEqual({
      projectId: PROJECT,
      message: "Rephrase this page",
      context: { app: "idea", route: "/pour-qui", page: "Pour qui", version: "0.1.0" },
    });
    // The next message continues the conversation the answer named.
    fireEvent.change(screen.getByRole("textbox", { name: "Write to Koklo" }), {
      target: { value: "Thanks" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]?.body).toMatchObject({ conversationId: "c1", message: "Thanks" });
  });

  it("can be stopped while Koklo writes", async () => {
    let release: (() => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            release = () => reject(new DOMException("aborted", "AbortError"));
            init?.signal?.addEventListener("abort", () => release?.());
          }),
      ),
    );
    draw(false);
    fireEvent.change(screen.getByRole("textbox", { name: "Write to Koklo" }), {
      target: { value: "a slow one" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const stop = await screen.findByRole("button", { name: "Stop the answer" });
    fireEvent.click(stop);
    await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeTruthy());
  });

  it("shows the server's own sentence when the AI budget is spent, with a way to try again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ code: "RATE_LIMITED", key: "kit.error.aiBudgetReached", params: {} }),
            {
              status: 429,
            },
          ),
      ),
    );
    draw(false);
    fireEvent.change(screen.getByRole("textbox", { name: "Write to Koklo" }), {
      target: { value: "Hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("AI budget");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("says why when the AI provider fails once the answer began, such as a rate limit on the key", async () => {
    const events = [{ type: "start" }, { type: "error", errorText: "kit.error.kokloProviderBusy" }];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), {
            headers: { "content-type": "text/event-stream" },
          }),
      ),
    );
    draw(false);
    fireEvent.change(screen.getByRole("textbox", { name: "Write to Koklo" }), {
      target: { value: "And then?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("limiting requests for your key");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("draws a confirmation card for an irreversible operation, and tells Koklo the decision", async () => {
    listMessages.mockResolvedValue({
      messages: [
        {
          id: "m1",
          role: "user",
          text: "seal it",
          parts: [{ type: "text", text: "seal it" }],
          redacted: false,
          createdAt: "",
        },
        {
          id: "m2",
          role: "assistant",
          text: "",
          redacted: false,
          createdAt: "",
          parts: [
            {
              type: "tool-example_seal",
              toolCallId: "t1",
              state: "output-available",
              input: { projectId: PROJECT, name: "Pierre" },
              output: {
                status: "confirmation",
                message: "wait",
                card: {
                  type: "confirmation",
                  confirmationId: "22222222-2222-4222-8222-222222222222",
                  operationId: "example.seal",
                  summary: "Seals the project's current version. It cannot be undone.",
                  status: "pending",
                  input: { projectId: PROJECT, name: "Pierre", notify: true, tags: ["a", "b"] },
                },
              },
            },
          ],
        },
      ],
    });
    listConversations.mockResolvedValue({ conversations: [conversation(1)], nextBefore: null });
    callOperation.mockResolvedValue({});
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)));
        return sse("Done.");
      }),
    );
    const changed = vi.fn();
    draw(true, changed);
    fireEvent.click(await screen.findByRole("button", { name: /Conversation 1/ }));
    const card = await screen.findByRole("article", {
      name: "Seals the project's current version",
    });
    // Rows a person reads: labels and plain values, no ids and no JSON.
    expect(within(card).getByText("Name")).toBeTruthy();
    expect(within(card).getByText("Pierre")).toBeTruthy();
    expect(within(card).getByText("Yes")).toBeTruthy();
    expect(within(card).getByText("a, b")).toBeTruthy();
    expect(card.textContent).not.toContain(PROJECT);
    expect(card.textContent).not.toContain("example.seal");
    fireEvent.click(within(card).getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect(callOperation).toHaveBeenCalledWith("agents.approveConfirmation", {
        confirmationId: "22222222-2222-4222-8222-222222222222",
      }),
    );
    expect(await within(card).findByText("Confirmed")).toBeTruthy();
    await waitFor(() => expect(bodies[0]?.message).toBe("I confirmed it, go ahead."));
    expect(bodies[0]).toMatchObject({ conversationId: conversation(1).id });
    // Koklo ran the approved call in that turn: once it is over, the windows read again what changed.
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  });

  it("keeps the person's decision on the card after a reload, from the server's status", async () => {
    const card = (status: string) => ({
      id: `m-${status}`,
      role: "assistant",
      text: "",
      redacted: false,
      createdAt: "",
      parts: [
        {
          type: "tool-example_seal",
          toolCallId: `t-${status}`,
          state: "output-available",
          output: {
            status: "confirmation",
            message: "wait",
            card: {
              type: "confirmation",
              confirmationId: "22222222-2222-4222-8222-222222222222",
              operationId: "example.seal",
              summary: "Seals the project.",
              status,
              input: {},
            },
          },
        },
      ],
    });
    listMessages.mockResolvedValue({ messages: [card("approved"), card("denied")] });
    listConversations.mockResolvedValue({ conversations: [conversation(1)], nextBefore: null });
    draw(true);
    fireEvent.click(await screen.findByRole("button", { name: /Conversation 1/ }));
    expect(await screen.findByText("Confirmed")).toBeTruthy();
    expect(screen.getByText("Refused")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });

  it("shows a done step as the operation's sentence, not its id", async () => {
    listMessages.mockResolvedValue({
      messages: [
        {
          id: "m1",
          role: "assistant",
          text: "",
          redacted: false,
          createdAt: "",
          parts: [
            {
              type: "tool-idea_updatePage",
              toolCallId: "t1",
              state: "output-available",
              output: {
                status: "done",
                summary: "Rewrites one page of the idea. Needs a base version.",
              },
            },
            {
              type: "tool-idea_get",
              toolCallId: "t2",
              state: "output-available",
              output: { status: "done" },
            },
          ],
        },
      ],
    });
    listConversations.mockResolvedValue({ conversations: [conversation(1)], nextBefore: null });
    draw(true);
    fireEvent.click(await screen.findByRole("button", { name: /Conversation 1/ }));
    expect(await screen.findByText("Done: Rewrites one page of the idea")).toBeTruthy();
    expect(screen.getByText("Done: Idea get")).toBeTruthy();
  });

  it("does not repeat the person's message when they try again", async () => {
    const bodies: Record<string, unknown>[] = [];
    let attempt = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)));
        attempt += 1;
        return attempt === 1
          ? new Response("{}", { status: 500 })
          : sse("All good.", { "x-koklo-conversation": "c1" });
      }),
    );
    draw(false);
    fireEvent.change(screen.getByRole("textbox", { name: "Write to Koklo" }), {
      target: { value: "Hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("All good.")).toBeTruthy();
    expect(screen.getAllByText("Hello")).toHaveLength(1);
    expect(bodies[1]).toMatchObject({ message: "Hello", retry: true });
  });

  it("aborts the request when the thread goes away, and never calls back after", async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            signal = init?.signal ?? undefined;
            signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      ),
    );
    listConversations.mockResolvedValue({ conversations: [], nextBefore: null });
    const view = draw(false);
    fireEvent.change(screen.getByRole("textbox", { name: "Write to Koklo" }), {
      target: { value: "Hello" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByRole("button", { name: "Stop the answer" });
    view.unmount();
    expect(signal?.aborted).toBe(true);
    // The aborted request must not refresh the list of conversations.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(listConversations).not.toHaveBeenCalled();
  });

  it("puts the cursor in the input after a new conversation and when the panel is enlarged", async () => {
    listConversations.mockResolvedValue({ conversations: [conversation(1)], nextBefore: null });
    const view = draw(true);
    fireEvent.click(await screen.findByRole("button", { name: "New conversation" }));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Write to Koklo" }));
    (document.activeElement as HTMLElement).blur();
    view.rerender(
      <LocaleProvider locale="en">
        <FormatProvider locale="en" timeZone="UTC">
          <QueryClientProvider client={new QueryClient()}>
            <KokloChat panel={panel(false)} projectId={PROJECT} version="0.1.0" />
          </QueryClientProvider>
        </FormatProvider>
      </LocaleProvider>,
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Write to Koklo" })),
    );
  });
});

describe("a conversation a window asks to show (KO-405)", () => {
  it("opens it in the panel, with what Koklo offers to do next", async () => {
    listMessages.mockResolvedValue({
      messages: [
        {
          id: "m1",
          role: "assistant",
          text: "Done.",
          parts: [
            { type: "text", text: "Done." },
            { type: "data-functional-questions", data: { runId: "r1", questions: ["Deposit?"] } },
          ],
          redacted: false,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    const id = conversation(1).id;
    render(
      <LocaleProvider locale="en">
        <FormatProvider locale="en" timeZone="UTC">
          <QueryClientProvider client={new QueryClient()}>
            <KokloChat
              panel={panel(false)}
              projectId={PROJECT}
              version="0.1.0"
              show={{ id, times: 1 }}
            />
          </QueryClientProvider>
        </FormatProvider>
      </LocaleProvider>,
    );
    expect(await screen.findByLabelText("Deposit?")).toBeTruthy();
    expect(listMessages).toHaveBeenCalledWith({ projectId: PROJECT, conversationId: id });
  });
});
