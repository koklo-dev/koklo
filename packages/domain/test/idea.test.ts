import { describe, expect, it } from "vitest";
import {
  countOpenQuestions,
  framingMissingLabel,
  framingReadiness,
  IDEA_CONTENT_MAX,
  IDEA_PAGE_LIMIT,
  IDEA_PRESENCE_TTL_MS,
  IDEA_SYNTHESIS_SLUG,
  IDEA_TRASH_DAYS,
  type IdeaPageStatus,
  InvalidIdeaError,
  ideaModifiedSince,
  ideaPageStatusAfterSave,
  ideaSlugOf,
  ideaVersionTag,
  isIdeaPresenceActive,
  isIdeaReorderComplete,
  isIdeaRestorable,
  isIdeaVersionTag,
  normalizeIdeaContent,
  normalizeIdeaTitle,
  uniqueIdeaSlug,
} from "../src/index.ts";

describe("idea: constants of decisions 3, 4, 5", () => {
  it("freezes the batch's bounds", () => {
    expect(IDEA_PAGE_LIMIT).toBe(50);
    expect(IDEA_TRASH_DAYS).toBe(30);
    expect(IDEA_CONTENT_MAX).toBe(50_000);
    expect(IDEA_PRESENCE_TTL_MS).toBe(45_000);
  });
});

describe("ideaSlugOf", () => {
  it("lowercase, without accents, [a-z0-9-], 40 characters, fallback page", () => {
    expect(ideaSlugOf("Été à Noël !")).toBe("ete-a-noel");
    expect(ideaSlugOf("Périmètre")).toBe("perimetre");
    expect(ideaSlugOf("x".repeat(80))).toHaveLength(40);
    expect(ideaSlugOf("!!!")).toBe("page");
    expect(ideaSlugOf("")).toBe("page");
  });
  it("does not keep a trailing hyphen after the cut", () => {
    expect(ideaSlugOf(`${"a".repeat(39)} b`)).toBe("a".repeat(39));
  });
});

describe("uniqueIdeaSlug", () => {
  it("returns the slug as is if it is free, otherwise suffix -2, -3", () => {
    expect(uniqueIdeaSlug("vision", [])).toBe("vision");
    expect(uniqueIdeaSlug("vision", ["vision"])).toBe("vision-2");
    expect(uniqueIdeaSlug("vision", ["vision", "vision-2"])).toBe("vision-3");
  });
  it("stays within 40 characters with the suffix", () => {
    const base = "a".repeat(40);
    const slug = uniqueIdeaSlug(base, [base]);
    expect(slug).toHaveLength(40);
    expect(slug.endsWith("-2")).toBe(true);
    expect(slug).toMatch(/^[a-z0-9-]{1,40}$/);
  });
});

describe("normalizeIdeaTitle", () => {
  it("trim, one line, 1 to 120 characters", () => {
    expect(normalizeIdeaTitle("  Vision  ")).toBe("Vision");
    expect(() => normalizeIdeaTitle("   ")).toThrow(InvalidIdeaError);
    expect(() => normalizeIdeaTitle("a".repeat(121))).toThrow(InvalidIdeaError);
    expect(normalizeIdeaTitle("a".repeat(120))).toHaveLength(120);
  });
  it("refuses line breaks and control characters", () => {
    expect(() => normalizeIdeaTitle("a\nb")).toThrow(InvalidIdeaError);
    expect(() => normalizeIdeaTitle("a\u0000b")).toThrow(InvalidIdeaError);
    expect(() => normalizeIdeaTitle("a\tb")).toThrow(InvalidIdeaError);
  });
});

describe("normalizeIdeaContent", () => {
  it("accepts multi-line Markdown, refuses NUL and more than 50,000 characters", () => {
    expect(normalizeIdeaContent("# a\n\nb\tc")).toBe("# a\n\nb\tc");
    expect(() => normalizeIdeaContent("a\u0000b")).toThrow(InvalidIdeaError);
    expect(() => normalizeIdeaContent("a".repeat(50_001))).toThrow(InvalidIdeaError);
    expect(normalizeIdeaContent("a".repeat(50_000))).toHaveLength(50_000);
  });
  it("refuses a lone UTF-16 surrogate", () => {
    expect(() => normalizeIdeaContent("a\ud800b")).toThrow(InvalidIdeaError);
  });
});

describe("ideaPageStatusAfterSave", () => {
  it("an empty content makes the page empty, a content on an empty page makes it a draft", () => {
    expect(ideaPageStatusAfterSave("draft", "   \n")).toBe("empty");
    expect(ideaPageStatusAfterSave("stable", "")).toBe("empty");
    expect(ideaPageStatusAfterSave("empty", "texte")).toBe("draft");
  });
  it("keeps the current status otherwise", () => {
    expect(ideaPageStatusAfterSave("review", "texte")).toBe("review");
    expect(ideaPageStatusAfterSave("stable", "texte")).toBe("stable");
  });
});

describe("isIdeaRestorable", () => {
  const now = new Date("2026-11-08T12:00:00Z");
  it("restorable up to 30 days included, not beyond", () => {
    expect(isIdeaRestorable(new Date("2026-11-07T12:00:00Z"), now)).toBe(true);
    expect(isIdeaRestorable(new Date("2026-10-09T12:00:00Z"), now)).toBe(true);
    expect(isIdeaRestorable(new Date("2026-10-09T11:59:59Z"), now)).toBe(false);
  });
});

describe("isIdeaReorderComplete", () => {
  it("exactly the set of active pages, without duplicates or unknown pages", () => {
    expect(isIdeaReorderComplete(["a", "b", "c"], ["c", "a", "b"])).toBe(true);
    expect(isIdeaReorderComplete(["a", "b", "c"], ["a", "b"])).toBe(false);
    expect(isIdeaReorderComplete(["a", "b", "c"], ["a", "a", "b"])).toBe(false);
    expect(isIdeaReorderComplete(["a", "b"], ["a", "b", "x"])).toBe(false);
    expect(isIdeaReorderComplete(["a", "b"], ["a", "x"])).toBe(false);
  });
});

describe("isIdeaPresenceActive", () => {
  const now = new Date("2026-11-08T12:00:00Z");
  it("active if seen less than 45 s ago", () => {
    expect(isIdeaPresenceActive(new Date("2026-11-08T11:59:30Z"), now)).toBe(true);
    expect(isIdeaPresenceActive(new Date("2026-11-08T11:59:14Z"), now)).toBe(false);
  });
});

describe("idea: version tag idea-vN (TK-91)", () => {
  it("builds idea-v<integer> from 1 to 9999 and reserves the slug _synthese", () => {
    expect(IDEA_SYNTHESIS_SLUG).toBe("_synthese");
    expect(ideaVersionTag(1)).toBe("idea-v1");
    expect(ideaVersionTag(9999)).toBe("idea-v9999");
    // A page slug never contains `_`: the Summary cannot be a page.
    expect(ideaSlugOf(IDEA_SYNTHESIS_SLUG)).not.toBe(IDEA_SYNTHESIS_SLUG);
  });

  it.each([0, -1, 10_000, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses the number %s",
    (n) => {
      expect(() => ideaVersionTag(n)).toThrow(InvalidIdeaError);
    },
  );

  it("only recognizes the labels built by the server", () => {
    expect(isIdeaVersionTag("idea-v1")).toBe(true);
    expect(isIdeaVersionTag("idea-v9999")).toBe(true);
    for (const bad of [
      "idea-v0",
      "idea-v01",
      "idea-v10000",
      "idea-v1\n",
      "v1",
      "idea-v1;x",
      "",
      3,
    ]) {
      expect(isIdeaVersionTag(bad), String(bad)).toBe(false);
    }
  });
});

describe("idea: threshold for moving on to framing (TK-91, B258)", () => {
  const page = (title: string, required: boolean, status: IdeaPageStatus) => ({
    title,
    required,
    status,
  });

  it("3 required pages stable out of 4: Périmètre is missing", () => {
    const readiness = framingReadiness([
      page("Vision", true, "stable"),
      page("Problème", true, "stable"),
      page("Utilisateurs", true, "stable"),
      page("Périmètre", true, "draft"),
      page("Glossaire", false, "empty"),
    ]);
    expect(readiness).toEqual({ ready: false, stable: 3, total: 5, missing: ["Périmètre"] });
  });

  it("all required pages stable: ready, even if the other pages are not", () => {
    const readiness = framingReadiness([
      page("Vision", true, "stable"),
      page("Mesure", false, "review"),
    ]);
    expect(readiness).toEqual({ ready: true, stable: 1, total: 2, missing: [] });
  });

  it("a renamed required page keeps its flag: the current title is shown", () => {
    const readiness = framingReadiness([
      page("Cible", true, "review"),
      page("Vision", true, "stable"),
    ]);
    expect(readiness.missing).toEqual(["Cible"]);
  });

  it("without any required page, the threshold is reached (nothing is required)", () => {
    expect(framingReadiness([]).ready).toBe(true);
  });

  it("the label names the missing pages, agreeing with the number", () => {
    expect(framingMissingLabel(["Périmètre"])).toBe("Périmètre stable");
    expect(framingMissingLabel(["Utilisateurs", "Périmètre"])).toBe(
      "Utilisateurs et Périmètre stables",
    );
    expect(framingMissingLabel(["Vision", "Utilisateurs", "Périmètre"])).toBe(
      "Vision, Utilisateurs et Périmètre stables",
    );
  });
});

describe("idea : questions ouvertes (TK-91, B258)", () => {
  it("counts the unchecked tasks, not the checked ones or plain bullets", () => {
    const md = [
      "# Hypothèses",
      "- [ ] Le client paiera-t-il ?",
      "- [x] Le marché existe",
      "- [X] Cible validée",
      "* [ ] Autre question",
      "  - [ ] Question imbriquée",
      "- simple puce",
      "- [] sans espace",
      "- [ ]sans séparation",
    ].join("\n");
    expect(countOpenQuestions(md)).toBe(3);
  });

  it("ignores tasks in a code block and counts an empty task", () => {
    const md = "```\n- [ ] exemple\n```\n- [ ]\n";
    expect(countOpenQuestions(md)).toBe(1);
  });

  it("an empty page has no open question", () => {
    expect(countOpenQuestions("")).toBe(0);
  });
});

describe("idea: changed since the frozen version (TK-91, B259)", () => {
  const frozen = { vision: 2, probleme: 1 };

  it("false if the pages and their versions are identical", () => {
    expect(ideaModifiedSince(frozen, { probleme: 1, vision: 2 })).toBe(false);
  });

  it("true if a page version changed, if a page is added or disappears", () => {
    expect(ideaModifiedSince(frozen, { vision: 3, probleme: 1 })).toBe(true);
    expect(ideaModifiedSince(frozen, { vision: 2, probleme: 1, mesure: 1 })).toBe(true);
    expect(ideaModifiedSince(frozen, { vision: 2 })).toBe(true);
  });

  it("an empty fingerprint against an empty folder: no change", () => {
    expect(ideaModifiedSince({}, {})).toBe(false);
  });
});
