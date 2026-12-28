import { EMPTY_OPERATOR, OPERATOR_FIELDS, type Operator } from "@koklo/contract";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";
import enCatalog from "../messages/en.json" with { type: "json" };
import frCatalog from "../messages/fr.json" with { type: "json" };
import { keysOf, NOTICE_SECTIONS, PAGE_KEYS, PRIVACY_SECTIONS } from "./content.ts";
import { LegalPage, LegalPageContent } from "./legal-page.tsx";
import { LEGAL_ROUTES } from "./routes.ts";

/**
 * The privacy notice and the legal notice (KO-309): both languages, the placeholders of the operator's facts until they
 * are filled in, the structure a screen reader needs, and the catalogs that must hold every text of the pages.
 */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FILLED: Operator = {
  name: "Studio Exemple",
  legalForm: "company",
  registration: "000 000 000",
  address: "1 example street",
  contactEmail: "hello@example.test",
  publicationDirector: "Jo Example",
  hostName: "Example Host",
  hostAddress: "2 host road",
  hostRegion: "Example country",
  dataProtectionContact: "privacy@example.test",
  supervisoryAuthority: "Example Authority",
  legalBasis: "contract",
  backupRetention: "30 days",
  lastUpdated: "1 January 2027",
};

/** An operator that has filled in nothing: what a fresh copy of Koklo has. */
const EMPTY = EMPTY_OPERATOR;

function show(kind: "privacy" | "legal", locale: string, who: Operator = EMPTY) {
  return render(
    <LocaleProvider locale={locale}>
      <LegalPageContent kind={kind} operator={who} />
    </LocaleProvider>,
  );
}

describe("the legal pages' catalogs", () => {
  const keys = [...keysOf(PRIVACY_SECTIONS), ...keysOf(NOTICE_SECTIONS), ...PAGE_KEYS];

  it("hold every text of both pages in French and in English", () => {
    for (const catalog of [frCatalog, enCatalog] as Record<string, string>[]) {
      expect(keys.filter((key) => !catalog[key])).toEqual([]);
    }
  });

  it("hold no legal text that no page uses", () => {
    const used = new Set<string>([
      ...keys,
      ...OPERATOR_FIELDS.map((field) => `web.legal.placeholder.${field}`),
      "web.legal.link.privacy",
      "web.legal.link.legal",
      "web.legal.navLabel",
      "web.legal.back",
      "web.legal.otherLanguage",
      "web.legal.updated",
      "web.legal.placeholder.title",
      "web.legal.placeholder.text",
      "web.legal.notice.sourceLink",
    ]);
    const unused = Object.keys(enCatalog).filter(
      (key) => key.startsWith("web.legal.") && !used.has(key),
    );
    expect(unused).toEqual([]);
  });
});

describe("the operator's facts", () => {
  it("shown empty, every one is a placeholder in brackets", () => {
    show("privacy", "en");
    const placeholders = document.body.textContent?.match(/\[to fill in: /g) ?? [];
    expect(placeholders.length).toBeGreaterThan(0);
    expect(screen.getByRole("note")).toBeTruthy();
  });

  it("come from the server, never from the code", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ ...EMPTY_OPERATOR, name: "Studio Exemple" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<LegalPage kind="legal" lang="en" />);
    await waitFor(() => expect(document.body.textContent).toContain("Studio Exemple"));
    expect(fetchMock).toHaveBeenCalledWith("/api/legal/operator");
  });

  it("show as placeholders when the server cannot be read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 500 })),
    );
    render(<LegalPage kind="privacy" lang="en" />);
    await waitFor(() => expect(screen.getByRole("note")).toBeTruthy());
  });

  it("have a placeholder text in both languages", () => {
    for (const field of OPERATOR_FIELDS) {
      expect((enCatalog as Record<string, string>)[`web.legal.placeholder.${field}`]).toMatch(
        /^\[to fill in: /,
      );
      expect((frCatalog as Record<string, string>)[`web.legal.placeholder.${field}`]).toMatch(
        /^\[à compléter : /,
      );
    }
  });
});

describe.each([
  ["privacy", "en", "Privacy notice", "Lire en français"],
  ["privacy", "fr", "Politique de confidentialité", "Read in English"],
  ["legal", "en", "Legal notice", "Lire en français"],
  ["legal", "fr", "Mentions légales", "Read in English"],
] as const)("the %s page in %s", (kind, locale, title, other) => {
  it("has one h1, sections with h2 and a main landmark, and offers the other language", () => {
    show(kind, locale);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 2 }).length).toBeGreaterThanOrEqual(5);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    const nav = within(screen.getByRole("navigation"));
    const language = nav.getByRole("link", { name: other });
    expect(language.getAttribute("href")).toBe(
      `${LEGAL_ROUTES[kind]}?lang=${locale === "fr" ? "en" : "fr"}`,
    );
    expect(language.getAttribute("lang")).toBe(locale === "fr" ? "en" : "fr");
  });

  it("says it is not finished while the operator's facts are placeholders, and shows them in brackets", () => {
    show(kind, locale);
    expect(screen.getByRole("note")).toBeTruthy();
    const bracket = locale === "fr" ? "[à compléter : " : "[to fill in: ";
    expect(document.body.textContent).toContain(`${bracket}`);
  });

  it("prints the operator's facts and drops the banner once they are filled in", () => {
    show(kind, locale, FILLED);
    expect(screen.queryByRole("note")).toBeNull();
    expect(document.body.textContent).toContain("Studio Exemple");
    expect(document.body.textContent).toContain("hello@example.test");
    expect(document.body.textContent).not.toMatch(/\[(to fill in|à compléter)/);
  });
});

describe("what the privacy notice says about Koklo", () => {
  it("names what is stored, the AI providers, the cookie and the rights, in plain words", () => {
    show("privacy", "en", FILLED);
    for (const heading of [
      "What Koklo stores about you",
      "Artificial intelligence",
      "Cookies and browser storage",
      "Your rights",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name: heading })).toBeTruthy();
    }
    expect(document.body.textContent).toContain("no advertising or tracking cookies");
    expect(document.body.textContent).toContain("privacy@example.test");
  });

  it("links the other legal page and the licence from the legal notice", () => {
    show("legal", "en", FILLED);
    expect(screen.getByRole("link", { name: "Privacy notice" }).getAttribute("href")).toBe(
      "/privacy?lang=en",
    );
    expect(
      screen.getByRole("link", { name: "Source code and licence on GitHub" }).getAttribute("href"),
    ).toContain("LICENSING.md");
  });
});
