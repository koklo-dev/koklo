import type { KokloConversation } from "@koklo/contract";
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

const { KokloChat, contextOf } = await import("./koklo-chat.tsx");

const PROJECT = "11111111-1111-4111-8111-111111111111";
const panel = (expanded: boolean, page: string | null = "Pour qui") =>
  ({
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

function draw(expanded: boolean) {
  return render(
    <LocaleProvider locale="en">
      <FormatProvider locale="en" timeZone="UTC">
        <QueryClientProvider
          client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
        >
          <KokloChat panel={panel(expanded)} projectId={PROJECT} version="0.1.0" />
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
                  input: { projectId: PROJECT, name: "Pierre" },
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
    draw(true);
    fireEvent.click(await screen.findByRole("button", { name: /Conversation 1/ }));
    const card = await screen.findByRole("article", { name: "example.seal" });
    expect(within(card).getByText("Pierre")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect(callOperation).toHaveBeenCalledWith("agents.approveConfirmation", {
        confirmationId: "22222222-2222-4222-8222-222222222222",
      }),
    );
    expect(await within(card).findByText("Confirmed")).toBeTruthy();
    await waitFor(() => expect(bodies[0]?.message).toBe("I confirmed it, go ahead."));
    expect(bodies[0]).toMatchObject({ conversationId: conversation(1).id });
  });
});
