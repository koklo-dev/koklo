import { describe, expect, it } from "vitest";
import { S05_DESKTOP, S05_PHONE } from "../src/demo/fin-mockups.ts";
import {
  DOCUMENT_MAX_BYTES,
  sanitizeCss,
  sanitizeDocument,
  utf8Bytes,
} from "../src/domain/sanitize.ts";

const clean = (html: string) => {
  const result = sanitizeDocument(html);
  if (!result.ok) throw new Error("refused");
  return result;
};

const body = (html: string) =>
  clean(`<!doctype html><html><head></head><body>${html}</body></html>`);

describe("the mockup sanitizer (KO-802)", () => {
  it("removes a <script> and an onclick, and says so", () => {
    const result = body(
      '<script>alert(1)</script><button data-k="cta" onclick="steal()">Continuer</button>',
    );
    expect(result.html).not.toMatch(/script|alert|onclick|steal/);
    expect(result.html).toContain('<button data-k="cta">Continuer</button>');
    expect(result.removed).toEqual(["<script>", "onclick"]);
  });

  it("keeps the structure, the texts, the inline CSS and the data-* keys", () => {
    const result = body(
      '<main style="display:flex;gap:12px"><h1 data-criterion="F-007.2">Vos coordonnées</h1>' +
        '<label for="phone">Téléphone</label><input id="phone" type="tel" value="06 12 34 56 78" data-state="error">' +
        '<a href="#top" data-goto="S-06">Continuer</a></main>',
    );
    expect(result.removed).toEqual([]);
    expect(result.html).toContain('<main style="display:flex;gap:12px">');
    expect(result.html).toContain('<h1 data-criterion="F-007.2">Vos coordonnées</h1>');
    expect(result.html).toContain(
      '<input id="phone" type="tel" value="06 12 34 56 78" data-state="error">',
    );
    expect(result.html).toContain('<a href="#top" data-goto="S-06">Continuer</a>');
    expect(result.html.startsWith("<!doctype html>\n<html>")).toBe(true);
  });

  it.each([
    ['<a href="javascript:alert(1)">x</a>', "javascript: URL"],
    ['<a href="https://evil.example/">x</a>', "url https://evil.example/"],
    ['<img src="https://evil.example/pixel.png" alt="">', "url https://evil.example/pixel.png"],
    ['<img src="//evil.example/p.png">', "url //evil.example/p.png"],
    ['<iframe src="https://koklo.example/"></iframe>', "<iframe>"],
    ['<object data="x.swf"></object>', "<object>"],
    ['<embed src="x">', "<embed>"],
    ['<form action="https://evil.example/collect"><input name="a"></form>', "form action"],
    ['<button formaction="https://evil.example/">x</button>', "form formaction"],
    ["<svg><script>alert(1)</script></svg>", "<script>"],
    ["<svg><foreignObject><p>x</p></foreignObject></svg>", "<foreignObject>"],
    ['<svg><a href="javascript:alert(1)"><text>x</text></a></svg>', "<a>"],
    [
      '<svg><use xlink:href="https://evil.example/s.svg#i"></use></svg>',
      "url https://evil.example/s.svg#i",
    ],
    ['<svg><animate attributeName="href" to="javascript:alert(1)"/></svg>', "<animate>"],
    ['<video src="x.mp4"></video>', "<video>"],
    ["<template><script>x</script></template>", "<template>"],
    ["<noscript><p>x</p></noscript>", "<noscript>"],
    ['<div onmouseover="x()" ONCLICK="y()">x</div>', "onmouseover"],
    ['<img src="x" onerror="alert(1)">', "url x"],
    [
      '<p style="background:url(https://evil.example/a.png)">x</p>',
      "url https://evil.example/a.png",
    ],
    ['<p style="behavior:url(x.htc)">x</p>', "url x.htc"],
    ['<p style="width:expression(alert(1))">x</p>', "expression()"],
  ])("drops %s", (html, removed) => {
    const result = body(html);
    expect(result.removed).toContain(removed);
    expect(result.html).not.toMatch(
      /javascript:|evil\.example|alert|<iframe|<object|<embed|<script/i,
    );
  });

  it("drops <base>, <link> and <meta http-equiv>, and keeps the charset and viewport", () => {
    const result = clean(
      '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=390">' +
        '<base href="https://evil.example/"><link rel="stylesheet" href="https://evil.example/a.css">' +
        '<meta http-equiv="refresh" content="0;url=https://evil.example/"><title>S-05</title></head><body></body></html>',
    );
    expect(result.removed).toEqual(["<base>", "<link>", "<meta http-equiv>"]);
    expect(result.html).toContain(
      '<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=390">',
    );
    expect(result.html).not.toContain("evil");
  });

  it("cleans the style sheets: imports, external URLs, obfuscated escapes; keeps images inside the document", () => {
    const image = "data:image/png;base64,iVBORw0KGgo=";
    const { css, removed } = sanitizeCss(
      `@import url("https://evil.example/a.css"); .a{background:url(${image})} .b{background:\\75 rl(https://evil.example/b.png)}` +
        ' .c{background-image:image-set("https://evil.example/c.png" 1x)} /* </style><script> */ .d{-moz-binding:url(x)}',
    );
    expect(css).toContain(`url(${image})`);
    expect(css).not.toMatch(/evil|<\/style|<script/);
    expect(removed).toEqual(
      expect.arrayContaining([
        '@import url("https://evil.example/a.css")',
        "url https://evil.example/b.png",
        "url https://evil.example/c.png",
        "-moz-binding",
      ]),
    );
  });

  it("never lets a style block close itself early", () => {
    const result = clean(
      "<!doctype html><html><head><style>.a::after{content:'</style><script>alert(1)</script>'}</style></head><body></body></html>",
    );
    expect(result.html).not.toContain("<script");
    expect((result.html.match(/<\/style>/g) ?? []).length).toBe(1);
  });

  it("unwraps an element it does not know, keeping its text", () => {
    const result = body("<custom-card><p>Bonjour</p></custom-card><marquee>Hé</marquee>");
    expect(result.html).toContain("<p>Bonjour</p>Hé");
    expect(result.removed).toEqual(["<custom-card>", "<marquee>"]);
  });

  it("escapes texts and attributes it writes back", () => {
    const result = body('<p title="a &quot;b&quot; &lt;c&gt;">1 &lt; 2 &amp; 3</p>');
    expect(result.html).toContain('<p title="a &quot;b&quot; &lt;c&gt;">1 &lt; 2 &amp; 3</p>');
  });

  it("refuses a document above 512 KB", () => {
    const heavy = `<p>${"x".repeat(DOCUMENT_MAX_BYTES)}</p>`;
    expect(sanitizeDocument(heavy)).toEqual({
      ok: false,
      reason: "tooLarge",
      bytes: utf8Bytes(heavy),
    });
  });

  it("leaves the board's S-05 as it is, and gives back what it gave (idempotent)", () => {
    for (const html of [S05_PHONE, S05_DESKTOP]) {
      const first = clean(html);
      expect(first.removed).toEqual([]);
      expect(clean(first.html).html).toBe(first.html);
    }
  });
});
