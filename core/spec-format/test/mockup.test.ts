import { describe, expect, it } from "vitest";
import {
  emitMockup,
  emitMockupDocument,
  MOCKUP_DOCUMENT_FILE,
  MOCKUP_DOCUMENT_MAX_BYTES,
  MOCKUP_FILE,
  type Mockup,
  MockupSchema,
  mockupDocumentKeyOf,
  mockupDocumentPathOf,
  mockupKeyOf,
  mockupPathOf,
  parseMockup,
  parseMockupDocument,
  utf8Bytes,
} from "../src/index.ts";

const mockup: Mockup = {
  screen: "S-05",
  revision: 2,
  supports: ["phone", "desktop"],
  drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
  pushedBy: "11111111-1111-4111-8111-111111111111",
  at: "2027-02-05T09:30:00.000Z",
  address: "reserver.salon-lumiere.fr/coordonnees",
  removed: { phone: ["script", "onclick"] },
  check: {
    lines: [
      { id: "charte", status: "passed" },
      {
        id: "criteria:F-007",
        status: "warning",
        detail: "3 of the 4 criteria of F-007 have their element: F-007.4 is missing.",
        count: { done: 3, total: 4 },
        items: [{ value: "F-007.4", kind: "criterion" }],
      },
      {
        id: "states",
        status: "warning",
        items: [{ value: "téléphone mal écrit", kind: "message" }],
      },
    ],
  },
};

describe("the mockup format (KO-802)", () => {
  it("writes the yaml in snake_case and reads it back the same", () => {
    const text = emitMockup(mockup);
    expect(text).toContain("drawn_by:");
    expect(text).toContain("pushed_by:");
    expect(text).toContain("- onclick");
    const read = parseMockup("design/mockups/S-05.yaml", text);
    expect(read).toEqual({ ok: true, value: mockup });
  });

  it("keeps the least a revision needs, and refuses what the format does not know", () => {
    const { pushedBy: _p, removed: _r, check: _c, address: _a, ...least } = mockup;
    expect(MockupSchema.safeParse(least).success).toBe(true);
    expect(MockupSchema.safeParse({ ...least, html: "<p>" }).success).toBe(false);
    expect(MockupSchema.safeParse({ ...least, removed: { watch: ["x"] } }).success).toBe(false);
    expect(MockupSchema.safeParse({ ...least, supports: [] }).success).toBe(false);
    const line = { id: "charte", status: "warning", items: [{ value: "#ff0000", kind: "hue" }] };
    expect(MockupSchema.safeParse({ ...least, check: { lines: [line] } }).success).toBe(false);
    expect(MockupSchema.safeParse({ ...least, address: "https://reserver.fr" }).success).toBe(
      false,
    );
  });

  it("keeps the client's validation with the revision and supports she validated (KO-808)", () => {
    const validated = {
      ...mockup,
      validated: {
        by: "22222222-2222-4222-8222-222222222222",
        at: "2027-02-06T10:00:00.000Z",
        revision: 2,
        supports: ["phone", "desktop"] as const,
      },
    };
    const text = emitMockup({
      ...validated,
      validated: { ...validated.validated, supports: ["phone", "desktop"] },
    });
    expect(text).toContain("validated:");
    expect(parseMockup("design/mockups/S-05.yaml", text).ok).toBe(true);
    expect(
      MockupSchema.safeParse({ ...validated, validated: { ...validated.validated, supports: [] } })
        .success,
    ).toBe(false);
  });

  it("reads a planned_for past, as the Design's files", () => {
    const read = parseMockup(
      "design/mockups/S-05.yaml",
      `${emitMockup(mockup)}planned_for: 0.2.0\n`,
    );
    expect(read.ok).toBe(true);
  });

  it("keeps a support's document as it is, its screen and support in its path", () => {
    const key = mockupDocumentKeyOf("S-05", "phone");
    expect(key).toBe("S-05/phone");
    const path = mockupDocumentPathOf(key);
    expect(path).toBe("design/mockups/S-05/phone.html");
    expect(MOCKUP_DOCUMENT_FILE.test(path)).toBe(true);
    const html = '<!doctype html>\n<html><body><p data-k="hello">Bonjour</p></body></html>\n';
    expect(emitMockupDocument({ screen: "S-05", support: "phone", html })).toBe(html);
    expect(parseMockupDocument(path, html)).toEqual({
      ok: true,
      key,
      value: { screen: "S-05", support: "phone", html },
    });
  });

  it("refuses a document above 512 KB, an empty one, and a file that is no support", () => {
    const heavy = `<p>${"é".repeat(MOCKUP_DOCUMENT_MAX_BYTES / 2)}</p>`;
    expect(utf8Bytes(heavy)).toBeGreaterThan(MOCKUP_DOCUMENT_MAX_BYTES);
    expect(parseMockupDocument("design/mockups/S-05/phone.html", heavy)).toMatchObject({
      ok: false,
      message: expect.stringContaining("512 KB"),
    });
    expect(parseMockupDocument("design/mockups/S-05/phone.html", "").ok).toBe(false);
    expect(parseMockupDocument("design/mockups/S-05/watch.html", "<p>").ok).toBe(false);
    expect(MOCKUP_DOCUMENT_FILE.test("design/mockups/S-05.html")).toBe(false);
  });

  it("keeps a mockup drawn for a later version in that version's folder (KO-810)", () => {
    const key = mockupKeyOf("S-14", "0.2.0");
    expect(key).toBe("v0.2.0/S-14");
    expect(mockupKeyOf("S-14", null)).toBe("S-14");
    const path = mockupPathOf(key);
    expect(path).toBe("design/mockups/v0.2.0/S-14.yaml");
    expect(MOCKUP_FILE.test(path)).toBe(true);
    expect(MOCKUP_FILE.test("design/mockups/v0.2/S-14.yaml")).toBe(false);
    const evolved = { ...mockup, screen: "S-14", evolution: "0.2.0" };
    expect(parseMockup(path, emitMockup(evolved))).toMatchObject({ ok: true, value: evolved });
    expect(MockupSchema.safeParse({ ...mockup, evolution: "v0.2.0" }).success).toBe(false);
    const documentKey = mockupDocumentKeyOf("S-14", "phone", "0.2.0");
    expect(documentKey).toBe("v0.2.0/S-14/phone");
    const documentPath = mockupDocumentPathOf(documentKey);
    expect(documentPath).toBe("design/mockups/v0.2.0/S-14/phone.html");
    expect(parseMockupDocument(documentPath, "<p>Bonjour</p>")).toEqual({
      ok: true,
      key: documentKey,
      value: { screen: "S-14", evolution: "0.2.0", support: "phone", html: "<p>Bonjour</p>" },
    });
  });
});
