import { fileURLToPath } from "node:url";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DesignError } from "../src/design-pull.ts";
import {
  CAPTURE_MAX_BYTES,
  type KeyBox,
  playwrightCandidates,
  pushScreenWith,
  readKeyBoxes,
  type ScreenBrowser,
  screenPushReport,
  ticketOf,
  urlOf,
} from "../src/tickets-screen.ts";

const PROJECT = "0b6f2d1e-8f43-4c3e-9d65-2d7a1c4b5e6f";
const answer = (value: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
});

const MOCKUP: KeyBox[] = [
  { key: "title", x: 24, y: 24, width: 400, height: 28, role: "heading", text: "Choisissez" },
  { key: "cta", x: 386, y: 268, width: 107, height: 40, role: "button", text: "Continuer" },
];

/** S-04 validated on the desktop and the phone, drawn on both. */
const CHECK = {
  key: "TK-112",
  screen: { id: "S-04", limit: 4 },
  supports: [
    { support: "desktop", mockup: { html: "<main data-k='page'></main>", width: 1280 } },
    { support: "phone", mockup: { html: "<main data-k='page'></main>", width: 390 } },
    { support: "tablet", mockup: null },
  ],
};

const PUSHED = {
  key: "TK-112",
  screen: "S-04",
  limit: 4,
  passed: false,
  drift: 6,
  supports: [
    {
      support: "desktop",
      passed: false,
      drift: 6,
      drifts: [{ key: "cta", text: "Continuer", kind: "down", pixels: 6 }],
      missing: ["price"],
    },
    { support: "phone", passed: true, drift: 0, drifts: [], missing: [] },
  ],
  check: {
    state: "failed",
    detail: "S-04 · le bouton « Continuer » est 6 px trop bas, seuil 4 px",
  },
};

function clientOf(check: unknown = CHECK) {
  const callTool = vi.fn(async (request: { name: string; arguments: Record<string, unknown> }) =>
    request.name === "tickets_screenCheck" ? answer(check) : answer(PUSHED),
  );
  return { callTool };
}

function browserOf(options: { capture?: string; empty?: boolean } = {}): ScreenBrowser & {
  measure: ReturnType<typeof vi.fn>;
} {
  return {
    measure: vi.fn(async (page: { html?: string; url?: string }) =>
      "html" in page
        ? { boxes: options.empty ? [] : MOCKUP }
        : {
            boxes: [
              ...MOCKUP.map((box) => (box.key === "cta" ? { ...box, y: 274 } : box)),
              { key: "other", x: 0, y: 0, width: 1, height: 1 },
            ],
            capture: options.capture ?? "iVBORw0KGgo=",
          },
    ),
    close: vi.fn(async () => undefined),
  };
}

describe("koklo tickets screen push", () => {
  it("measures the mockup and the built page on each drawn support and sends both, with the capture", async () => {
    const client = clientOf();
    const browser = browserOf();
    const { answer: pushed, warnings } = await pushScreenWith(client, browser, PROJECT, {
      ticket: "tk-112",
      url: "http://localhost:5173/creneaux",
      headSha: "d".repeat(40),
    });
    expect(pushed.drift).toBe(6);
    expect(warnings).toEqual([]);
    expect(browser.measure).toHaveBeenCalledWith(
      { url: "http://localhost:5173/creneaux" },
      { width: 390, height: 844 },
      { capture: true },
    );
    const sent = client.callTool.mock.calls[1]?.[0];
    expect(sent?.name).toBe("tickets_pushScreen");
    expect(sent?.arguments).toMatchObject({
      projectId: PROJECT,
      ticket: "TK-112",
      headSha: "d".repeat(40),
    });
    const supports = sent?.arguments.supports as Record<string, unknown>[];
    expect(supports.map((item) => [item.support, item.width, item.height])).toEqual([
      ["desktop", 1280, 800],
      ["phone", 390, 844],
    ]);
    // Only the mockup's keys are sent for the built page.
    expect((supports[0]?.built as KeyBox[] | undefined)?.map((box) => box.key)).toEqual([
      "title",
      "cta",
    ]);
    expect(supports[0]?.capture).toBe("iVBORw0KGgo=");
  });

  it("sends a too large capture without it, and skips a mockup without keys", async () => {
    const large = await pushScreenWith(
      clientOf(),
      browserOf({ capture: "A".repeat(Math.ceil((CAPTURE_MAX_BYTES * 4) / 3) + 8) }),
      PROJECT,
      { ticket: "TK-112", url: "https://preview.example.com/" },
    );
    expect(large.warnings).toEqual([
      "The desktop capture is larger than 2 MB: sent without it.",
      "The phone capture is larger than 2 MB: sent without it.",
    ]);
    await expect(
      pushScreenWith(clientOf(), browserOf({ empty: true }), PROJECT, {
        ticket: "TK-112",
        url: "https://preview.example.com/",
      }),
    ).rejects.toThrow("No support of the mockup carries data-k keys.");
  });

  it("refuses a ticket without screen or mockup, and says what a ticket and an address are", async () => {
    await expect(
      pushScreenWith(clientOf({ ...CHECK, screen: null }), browserOf(), PROJECT, {
        ticket: "TK-113",
        url: "http://localhost/",
      }),
    ).rejects.toThrow("TK-113 has no screen to compare.");
    await expect(
      pushScreenWith(clientOf({ ...CHECK, supports: [] }), browserOf(), PROJECT, {
        ticket: "TK-112",
        url: "http://localhost/",
      }),
    ).rejects.toThrow("The mockup of S-04 is not drawn yet");
    expect(ticketOf(" 112 ")).toBe("TK-112");
    expect(() => ticketOf("S-04")).toThrow(DesignError);
    expect(() => urlOf("file:///etc/passwd")).toThrow("is not the address of a page");
    expect(() => urlOf("nope")).toThrow(DesignError);
  });

  it("prints each support's verdict, what drifts, and the pull request's check", () => {
    expect(screenPushReport(PUSHED as never, ["a warning"])).toBe(
      [
        "Pushed the built S-04 of TK-112 (limit 4 px).",
        "  ✗ desktop: largest drift 6 px",
        "      cta (Continuer) 6 px down",
        "      price is missing from the built page",
        "  ✓ phone: largest drift 0 px",
        "! a warning",
        "",
        "Pull request check: S-04 · le bouton « Continuer » est 6 px trop bas, seuil 4 px",
        "The built screen drifts from the validated one: put the elements back, or take the change through Mockups and the client's validation.",
        "",
      ].join("\n"),
    );
    expect(
      screenPushReport({ ...PUSHED, passed: true, check: null, supports: [] } as never),
    ).toContain("No open pull request yet");
  });
});

describe("where Playwright is looked for (KO-913)", () => {
  it("in the repository the command runs in first, then beside the command line", () => {
    const e2e = fileURLToPath(new URL("../../../e2e", import.meta.url));
    const candidates = playwrightCandidates(e2e);
    // The e2e folder reaches Playwright: resolved to a file there.
    expect(candidates[0]).toMatch(/^file:.*playwright/);
    expect(candidates.slice(-3)).toEqual(["playwright", "playwright-core", "@playwright/test"]);
  });
});

describe("the boxes read inside the page", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads every data-k element's box from the page's corner, its role and its text", () => {
    const element = (tag: string, attributes: Record<string, string>, text = "") => ({
      tagName: tag,
      innerText: text,
      getAttribute: (name: string) => attributes[name] ?? null,
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 40 }),
    });
    vi.stubGlobal("window", { scrollX: 0, scrollY: 100 });
    vi.stubGlobal("document", {
      querySelectorAll: () => [
        element("BUTTON", { "data-k": "cta" }, "  Continuer \n"),
        element("INPUT", { "data-k": "send", type: "submit" }),
        element("INPUT", { "data-k": "mail", placeholder: "E-mail" }),
        element("A", { "data-k": "back" }, "Retour"),
        element("H1", { "data-k": "title" }, "Choisissez"),
        element("SELECT", { "data-k": "who" }),
        element("IMG", { "data-k": "logo", alt: "Atelier" }),
        element("P", { "data-k": "hint" }, "45 min"),
        element("DIV", { "data-k": "card" }, "Long text"),
        element("DIV", { "data-k": "" }),
      ],
    });
    const boxes = readKeyBoxes();
    expect(boxes[0]).toEqual({
      key: "cta",
      x: 10,
      y: 120,
      width: 100,
      height: 40,
      role: "button",
      text: "Continuer",
    });
    expect(boxes.map((box) => [box.key, box.role, box.text])).toEqual([
      ["cta", "button", "Continuer"],
      ["send", "button", undefined],
      ["mail", "field", "E-mail"],
      ["back", "link", "Retour"],
      ["title", "heading", "Choisissez"],
      ["who", "field", undefined],
      ["logo", "image", "Atelier"],
      ["hint", "text", "45 min"],
      ["card", "other", undefined],
    ]);
  });
});
