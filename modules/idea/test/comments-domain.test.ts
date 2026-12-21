import { describe, expect, it } from "vitest";
import {
  COMMENT_RATE,
  cleanCommentBody,
  elisionOf,
  secondsUntilAllowed,
} from "../src/domain/comments.ts";

const NOW = new Date("2026-02-03T12:00:00Z");
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe("cleanCommentBody", () => {
  it("keeps the words, the line breaks and the angle brackets as they are", () => {
    expect(cleanCommentBody("  Bonjour\r\n\r\n<b>vous</b> & « ça »  ")).toBe(
      "Bonjour\n\n<b>vous</b> & « ça »",
    );
  });

  it("drops control characters, not the new line", () => {
    expect(cleanCommentBody("a\u0000b\u001b[1mc\u0085d\u2028e\nf")).toBe("ab[1mcde\nf");
  });

  it("drops the characters that reorder or hide text (bidi, zero width)", () => {
    expect(cleanCommentBody("a\u202Eb\u2066c\u2069d\u200Be\u200Ff\u202Ag")).toBe("abcdefg");
  });

  it("leaves nothing of a blank text", () => {
    expect(cleanCommentBody(" \n\t ")).toBe("");
  });
});

describe("secondsUntilAllowed", () => {
  const recent = (count: number, minutes: number) =>
    Array.from({ length: count }, (_, index) => minutesAgo(minutes + index * 0.01));

  it("allows a person who wrote less than the short limit", () => {
    expect(
      secondsUntilAllowed(recent(COMMENT_RATE.client.shortLimit - 1, 1), NOW, COMMENT_RATE.client),
    ).toBe(0);
  });

  it("makes her wait until the oldest counted message leaves the window", () => {
    const times = [1, 2, 3, 4, 5].map(minutesAgo);
    // The fifth, 5 minutes ago, leaves the 10 minutes' window in 5 minutes.
    expect(secondsUntilAllowed(times, NOW, COMMENT_RATE.client)).toBe(300);
  });

  it("does not count what is older than the window", () => {
    expect(secondsUntilAllowed([1, 2, 3, 4, 11].map(minutesAgo), NOW, COMMENT_RATE.client)).toBe(0);
  });

  it("lets the team write more than the client before it waits", () => {
    const times = [1, 2, 3, 4, 5].map(minutesAgo);
    expect(secondsUntilAllowed(times, NOW, COMMENT_RATE.client)).toBe(300);
    expect(secondsUntilAllowed(times, NOW, COMMENT_RATE.team)).toBe(0);
  });

  it("holds a day's limit", () => {
    const times = Array.from({ length: COMMENT_RATE.client.dayLimit }, (_, index) =>
      minutesAgo(60 + index),
    );
    // The thirtieth, 89 minutes ago, leaves the day in 24 h minus 89 min.
    expect(secondsUntilAllowed(times, NOW, COMMENT_RATE.client)).toBe(24 * 3600 - 89 * 60);
  });
});

describe("elisionOf", () => {
  it("elides before a vowel and a silent h, not before a consonant", () => {
    expect(elisionOf("Atelier Lumière")).toBe("yes");
    expect(elisionOf("Hôtel Nord")).toBe("yes");
    expect(elisionOf("Éclair")).toBe("yes");
    expect(elisionOf("Studio Nord")).toBe("no");
    expect(elisionOf("")).toBe("no");
  });
});
