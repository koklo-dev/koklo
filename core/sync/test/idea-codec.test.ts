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
