import { describe, expect, it } from "vitest";
import { defaultCodecs, ideaPageCodec } from "../src/codecs.ts";

const page = {
  id: "pour-qui",
  title: "Pour qui",
  status: "draft",
  required: false,
  origin: "agent",
  updatedAt: "2026-11-05",
  contributors: ["Awa"],
  contentMd: "Les clientes du salon.\n",
};

describe("idea-page codec", () => {
  it("is registered, and owns idea pages but not the folder's other files", () => {
    const codecs = defaultCodecs();
    expect(codecs.has("idea-page")).toBe(true);
    expect(codecs.forPath("idea/besoin.md")?.kind).toBe("idea-page");
    expect(codecs.forPath("idea/_index.yaml")).toBeUndefined();
    expect(codecs.forPath("idea/_synthese.md")).toBeUndefined();
    expect(codecs.forPath("features/F-001-x.md")?.kind).toBe("feature");
  });

  it("gives one Markdown file per page, named after its id", () => {
    expect(ideaPageCodec.keyOf(page)).toBe("pour-qui");
    expect(ideaPageCodec.pathOf("pour-qui", page)).toBe("idea/pour-qui.md");
  });

  it("writes a page and reads it back unchanged", () => {
    const valid = ideaPageCodec.validate(page);
    expect(valid.ok).toBe(true);
    const parsed = ideaPageCodec.parse("idea/pour-qui.md", ideaPageCodec.emit(page));
    expect(parsed).toEqual({ ok: true, key: "pour-qui", data: page });
  });

  it("normalises what the file cannot keep, so a stored page reads back unchanged", () => {
    const valid = ideaPageCodec.validate({
      ...page,
      updatedAt: "2026-11-05T09:30:00.000Z",
      contentMd: "  \n\n",
    });
    expect(valid).toEqual({
      ok: true,
      data: { ...page, updatedAt: "2026-11-05", contentMd: "" },
    });
    if (!valid.ok) return;
    expect(ideaPageCodec.parse("idea/pour-qui.md", ideaPageCodec.emit(valid.data))).toEqual({
      ok: true,
      key: "pour-qui",
      data: valid.data,
    });
  });

  it("refuses a page with a bad id or an unknown field", () => {
    expect(ideaPageCodec.validate({ ...page, id: "Pour Qui" }).ok).toBe(false);
    expect(ideaPageCodec.validate({ ...page, extra: 1 }).ok).toBe(false);
  });
});

describe("idea-version codec (KO-203)", () => {
  const version = {
    number: 1,
    publishedAt: "2026-02-02T10:15:00.000Z",
    pages: [{ id: "besoin", version: 2, contentMd: "Réserver en ligne.\n" }],
  };

  it("owns only the version files, keyed by the number", () => {
    const codec = defaultCodecs().get("idea-version");
    expect(codec.keyOf(version)).toBe("1");
    expect(codec.pathOf("1", version)).toBe("idea/versions/1.yaml");
    expect(codec.owns("idea/versions/1.yaml")).toBe(true);
    expect(defaultCodecs().forPath("idea/versions/12.yaml")?.kind).toBe("idea-version");
    expect(codec.owns("idea/besoin.md")).toBe(false);
    expect(defaultCodecs().forPath("idea/besoin.md")?.kind).toBe("idea-page");
  });

  it("validates, writes and reads the file back", () => {
    const codec = defaultCodecs().get("idea-version");
    const valid = codec.validate(version);
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;
    expect(codec.parse("idea/versions/1.yaml", codec.emit(valid.data))).toEqual({
      ok: true,
      key: "1",
      data: version,
    });
    expect(codec.validate({ ...version, number: 0 }).ok).toBe(false);
  });
});

describe("idea codecs, stricter reading (KO-203)", () => {
  const frozen = defaultCodecs().get("idea-version");
  const yaml = frozen.emit({
    number: 3,
    publishedAt: "2026-02-02T10:15:00.000Z",
    pages: [{ id: "besoin", version: 1, contentMd: "x" }],
  });

  it("refuses a version file whose number is not the one in its name", () => {
    expect(frozen.parse("idea/versions/3.yaml", yaml).ok).toBe(true);
    expect(frozen.parse("idea/versions/1.yaml", yaml).ok).toBe(false);
  });

  it("marks versions frozen, and pages not", () => {
    expect(frozen.immutable).toBe(true);
    expect(ideaPageCodec.immutable).toBeUndefined();
  });

  it("caps a page's text at 50 000 characters, as a version does", () => {
    expect(ideaPageCodec.validate({ ...page, contentMd: "a".repeat(50_000) }).ok).toBe(true);
    expect(ideaPageCodec.validate({ ...page, contentMd: "a".repeat(50_001) }).ok).toBe(false);
  });
});
