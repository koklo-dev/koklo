/// <reference lib="dom" />
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { answerOf, connect, DesignError, projectOf } from "./design-pull.ts";
import type { RelayConfig } from "./relay.ts";

/** The roles Koklo names an element by (`le bouton « Continuer »`), as `tickets.pushScreen` takes them. */
export type ElementRole = "button" | "link" | "heading" | "field" | "image" | "text" | "other";

/** The box of one `data-k` element, in CSS pixels from the page's top left corner. */
export interface KeyBox {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly role?: ElementRole;
  readonly text?: string;
}

/** What a page gave: its keyed boxes, and its capture (a PNG in base64) when asked. */
export interface Measured {
  readonly boxes: readonly KeyBox[];
  readonly capture?: string;
}

/**
 * The headless browser that lays both pages out (the same one for the mockup and the built page, so fonts and
 * rounding are alike). `koklo tickets screen push` opens Playwright's Chromium; the tests give their own.
 */
export interface ScreenBrowser {
  measure(
    page: { readonly html: string } | { readonly url: string },
    viewport: { readonly width: number; readonly height: number },
    options: { readonly capture: boolean },
  ): Promise<Measured>;
  close(): Promise<void>;
}

/** The viewport height a support is measured at (its width is the Design's). */
export const HEIGHTS = { desktop: 800, tablet: 1024, phone: 844 } as const;
export type Support = keyof typeof HEIGHTS;

/** A capture larger than this is not sent (Koklo refuses it): the boxes still are. */
export const CAPTURE_MAX_BYTES = 2 * 1024 * 1024;

/** `tickets.screenCheck` as far as the push reads it: the validated supports and their mockup. */
interface ScreenCheckView {
  readonly key: string;
  readonly screen: { readonly id: string; readonly limit: number } | null;
  readonly supports: readonly {
    readonly support: Support;
    readonly mockup: { readonly html: string; readonly width: number } | null;
  }[];
}

/** What `tickets.pushScreen` answers (KO-908). */
export interface ScreenPushAnswer {
  readonly key: string;
  readonly screen: string;
  readonly limit: number;
  readonly passed: boolean;
  readonly drift: number;
  readonly supports: readonly {
    readonly support: Support;
    readonly passed: boolean;
    readonly drift: number;
    readonly drifts: readonly {
      readonly key: string;
      readonly text: string;
      readonly kind: string;
      readonly pixels: number;
    }[];
    readonly missing: readonly string[];
  }[];
  readonly check: { readonly state: string; readonly detail: string } | null;
}

export interface ScreenPushOptions {
  /** `TK-112`. */
  readonly ticket: string;
  /** The built page's address (a preview deployment, or the local server the CI started). */
  readonly url: string;
  readonly project?: string;
  /** The head commit the screen was built from (the CI's `GITHUB_SHA`); the open pull request's by default. */
  readonly headSha?: string;
}

const TICKET = /^(?:TK-)?(\d{1,9})$/i;

/** `TK-112` from what the person typed, or a sentence saying what a ticket is. */
export function ticketOf(typed: string): string {
  const found = TICKET.exec(typed.trim());
  if (!found) throw new DesignError(`${typed} is not a ticket: give one such as TK-112.`);
  return `TK-${Number(found[1])}`;
}

/** The built page's address: http or https only. */
export function urlOf(typed: string): string {
  try {
    const url = new URL(typed);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    // Said below.
  }
  throw new DesignError(
    `${typed} is not the address of a page: give one such as http://localhost:5173/creneaux.`,
  );
}

const bytesOf = (base64: string) => Math.floor((base64.length * 3) / 4);

/**
 * Measures the ticket's mockup and the built page on each validated support, in the same browser, and sends both sets
 * of boxes with the built page's capture (`tickets.pushScreen`). Only the mockup's keys are measured on the built page.
 */
export async function pushScreenWith(
  client: {
    callTool(request: { name: string; arguments: Record<string, unknown> }): Promise<unknown>;
  },
  browser: ScreenBrowser,
  projectId: string,
  options: ScreenPushOptions,
): Promise<{ answer: ScreenPushAnswer; warnings: string[] }> {
  const ticket = ticketOf(options.ticket);
  const url = urlOf(options.url);
  const check = answerOf(
    (await client.callTool({
      name: "tickets_screenCheck",
      arguments: { projectId, ticket },
    })) as CallToolResult,
  ) as ScreenCheckView;
  if (!check.screen) throw new DesignError(`${ticket} has no screen to compare.`);
  const drawn = check.supports.filter((entry) => entry.mockup !== null);
  if (drawn.length === 0) {
    throw new DesignError(
      `The mockup of ${check.screen.id} is not drawn yet: nothing to compare with.`,
    );
  }
  const warnings: string[] = [];
  const supports: Record<string, unknown>[] = [];
  for (const entry of drawn) {
    const mockupPage = entry.mockup as { html: string; width: number };
    const viewport = { width: mockupPage.width, height: HEIGHTS[entry.support] ?? 800 };
    const mockup = await browser.measure({ html: mockupPage.html }, viewport, { capture: false });
    if (mockup.boxes.length === 0) {
      warnings.push(`The ${entry.support} mockup has no data-k key: skipped.`);
      continue;
    }
    const keys = new Set(mockup.boxes.map((box) => box.key));
    const built = await browser.measure({ url }, viewport, { capture: true });
    let capture = built.capture;
    if (capture && bytesOf(capture) > CAPTURE_MAX_BYTES) {
      warnings.push(`The ${entry.support} capture is larger than 2 MB: sent without it.`);
      capture = undefined;
    }
    supports.push({
      support: entry.support,
      width: viewport.width,
      height: viewport.height,
      mockup: mockup.boxes,
      built: built.boxes.filter((box) => keys.has(box.key)),
      ...(capture ? { capture } : {}),
    });
  }
  if (supports.length === 0) throw new DesignError("No support of the mockup carries data-k keys.");
  const answer = answerOf(
    (await client.callTool({
      name: "tickets_pushScreen",
      arguments: {
        projectId,
        ticket,
        supports,
        ...(options.headSha ? { headSha: options.headSha } : {}),
      },
    })) as CallToolResult,
  ) as ScreenPushAnswer;
  return { answer, warnings };
}

/** What the person reads after a push: each support's verdict, what drifts, and the pull request's check. */
export function screenPushReport(
  answer: ScreenPushAnswer,
  warnings: readonly string[] = [],
): string {
  const lines = [`Pushed the built ${answer.screen} of ${answer.key} (limit ${answer.limit} px).`];
  for (const support of answer.supports) {
    lines.push(
      `  ${support.passed ? "✓" : "✗"} ${support.support}: largest drift ${support.drift} px`,
    );
    for (const drift of support.drifts) {
      lines.push(`      ${drift.key} (${drift.text}) ${drift.pixels} px ${drift.kind}`);
    }
    for (const key of support.missing) lines.push(`      ${key} is missing from the built page`);
  }
  for (const warning of warnings) lines.push(`! ${warning}`);
  lines.push(
    "",
    answer.check
      ? `Pull request check: ${answer.check.detail}`
      : "No open pull request yet: the check follows once one is open and the screen pushed for it.",
    answer.passed
      ? "The built screen matches the validated one."
      : "The built screen drifts from the validated one: put the elements back, or take the change through Mockups and the client's validation.",
    "",
  );
  return lines.join("\n");
}

/**
 * Reads the keyed boxes of the page the browser shows: every element carrying a `data-k`, its box from the page's top
 * left corner, its role and the start of its text when it names it. Runs inside the page, so it closes over nothing.
 */
export function readKeyBoxes(): KeyBox[] {
  const roleOf = (element: Element): ElementRole => {
    const role = element.getAttribute("role");
    const tag = element.tagName;
    if (role === "button" || tag === "BUTTON") return "button";
    if (tag === "INPUT") {
      const type = (element.getAttribute("type") ?? "").toLowerCase();
      return type === "submit" || type === "button" ? "button" : "field";
    }
    if (role === "link" || tag === "A") return "link";
    if (role === "heading" || /^H[1-6]$/.test(tag)) return "heading";
    if (tag === "TEXTAREA" || tag === "SELECT") return "field";
    if (role === "img" || tag === "IMG" || tag === "SVG") return "image";
    if (tag === "P" || tag === "SPAN" || tag === "LABEL" || tag === "STRONG") return "text";
    return "other";
  };
  const boxes: KeyBox[] = [];
  for (const element of Array.from(document.querySelectorAll("[data-k]"))) {
    const key = element.getAttribute("data-k") ?? "";
    if (!key) continue;
    const rect = element.getBoundingClientRect();
    const role = roleOf(element);
    const said =
      role === "other"
        ? ""
        : (
            (element as HTMLElement).innerText ||
            element.getAttribute("aria-label") ||
            element.getAttribute("alt") ||
            element.getAttribute("placeholder") ||
            ""
          )
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 80);
    boxes.push({
      key,
      x: rect.left + window.scrollX,
      y: rect.top + window.scrollY,
      width: rect.width,
      height: rect.height,
      role,
      ...(said ? { text: said } : {}),
    });
  }
  return boxes;
}

interface PlaywrightPage {
  setViewportSize(size: { width: number; height: number }): Promise<void>;
  setContent(html: string, options: { waitUntil: string }): Promise<void>;
  goto(url: string, options: { waitUntil: string }): Promise<unknown>;
  evaluate<T>(fn: () => T): Promise<T>;
  screenshot(options: { type: "png" }): Promise<Uint8Array>;
  close(): Promise<void>;
}

/**
 * Where Playwright is looked for: the repository the command runs in first (its `node_modules`, as a bare `import`
 * would resolve from the CLI's own folder, not the person's repository: KO-913), then beside the CLI.
 */
export function playwrightCandidates(cwd = process.cwd()): string[] {
  const fromRepository = createRequire(join(cwd, "package.json"));
  const candidates: string[] = [];
  for (const name of ["playwright", "playwright-core", "@playwright/test"]) {
    try {
      candidates.push(pathToFileURL(fromRepository.resolve(name)).href);
    } catch {
      // Not in the repository.
    }
  }
  return [...candidates, "playwright", "playwright-core", "@playwright/test"];
}

/**
 * Playwright's Chromium, loaded when the command runs: the CLI does not ship a browser, the repository's CI already
 * has one (`pnpm exec playwright install chromium`).
 */
export async function playwrightBrowser(): Promise<ScreenBrowser> {
  let chromium:
    | { launch(): Promise<{ newPage(): Promise<PlaywrightPage>; close(): Promise<void> }> }
    | undefined;
  for (const name of playwrightCandidates()) {
    try {
      // A CommonJS file imported by its path gives its exports as `default` only.
      const loaded = (await import(name)) as {
        chromium?: typeof chromium;
        default?: { chromium?: typeof chromium };
      };
      chromium = loaded.chromium ?? loaded.default?.chromium;
      if (chromium) break;
    } catch {
      // The next one.
    }
  }
  if (!chromium) {
    throw new DesignError(
      "koklo tickets screen push needs Playwright: add it to the repository (pnpm add -D playwright) and install Chromium (pnpm exec playwright install chromium).",
    );
  }
  const browser = await chromium.launch();
  return {
    async measure(page, viewport, options) {
      const tab = await browser.newPage();
      try {
        await tab.setViewportSize(viewport);
        if ("html" in page) await tab.setContent(page.html, { waitUntil: "load" });
        else await tab.goto(page.url, { waitUntil: "networkidle" });
        const boxes = await tab.evaluate(readKeyBoxes);
        if (!options.capture) return { boxes };
        const png = await tab.screenshot({ type: "png" });
        return { boxes, capture: Buffer.from(png).toString("base64") };
      } finally {
        await tab.close();
      }
    },
    close: () => browser.close(),
  };
}

/**
 * `koklo tickets screen push TK-112 --url <built page>` (KO-908): with the person's token (and so their rights), reads
 * the ticket's validated supports and mockups, measures them and the built page in one headless browser, and sends
 * both sets of boxes and the capture; Koklo compares them and the pull request's check follows. A token without
 * `tickets.manage` is refused by Koklo and nothing is stored.
 */
export async function ticketsScreenPush(
  config: RelayConfig,
  options: ScreenPushOptions,
  openBrowser: () => Promise<ScreenBrowser> = playwrightBrowser,
): Promise<{ answer: ScreenPushAnswer; warnings: string[] }> {
  ticketOf(options.ticket);
  urlOf(options.url);
  const client = await connect(config);
  try {
    const projectId = await projectOf(client, options.project);
    const browser = await openBrowser();
    try {
      return await pushScreenWith(client, browser, projectId, options);
    } finally {
      await browser.close();
    }
  } finally {
    await client.close();
  }
}
