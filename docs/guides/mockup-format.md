# The mockup format

A screen's mockup (sprint 8, KO-802) is what the coding agent reproduces: one plain HTML document per support, written
with the charte's tokens, stored in the spec beside the screen. This guide is for whoever writes one: a local agent
that pushes it (`koklo design push S-05`, KO-804), Koklo when it draws (KO-805), a retouch (KO-807).

## Files

```
design/mockups/S-05.yaml          the current revision (kind mockups.mockup)
design/mockups/S-05/phone.html    the document drawn on the phone (kind mockups.document)
design/mockups/S-05/desktop.html  on the computer
design/mockups/S-05/tablet.html   on the tablet
```

The spec is at `spec_version: 5` (format 4 plus these files: nothing else moves; a project at 4 is raised to 5, in
one commit that changes only `koklo.yaml`, the first time a mockup is written). The schemas are `MockupSchema` and
`MockupDocumentSchema` in `core/spec-format` (`mockup.ts`); the codecs `mockupCodec` and `mockupDocumentCodec` in
`core/sync`, synced while the Design is previewed.

```yaml
screen: S-05
revision: 2
supports: [phone, desktop]
drawn_by:
  kind: agent            # agent, koklo or person
  name: Claude Code · poste de Léa
pushed_by: 11111111-1111-4111-8111-111111111111   # who sent it: a person's id, or koklo
at: 2027-01-12T10:24:00+01:00
address: reserver.salon-lumiere.fr/coordonnees    # what the browser bar shows, without its scheme
removed:                 # what the sanitizer removed from each document, once per kind
  phone: ["<script>", "onclick"]
check:                   # Koklo's check (KO-803)
  lines:
    - { id: charte, status: passed }
```

- `revision` starts at 1 and grows by one at every push, drawing by Koklo or retouch. The yaml always describes the
  current revision; git keeps the earlier ones.
- `supports` lists the supports drawn, one document each. A revision that redraws only the phone keeps the computer's
  document of the revision before, and lists both.
- `address` is optional: left out, the browser frame shows no address (KO-1229 gives the project one).

## The document

A complete HTML page (`<!doctype html><html><head>…</head><body>…</body></html>`), static, in UTF-8.

- **Width**: the support's width in CSS pixels, as the Design's supports say (phone 390, desktop 1440, tablet 768).
  The frame lays the page out at that width and scales it to the canvas: write the real sizes, never a scaled copy.
  The frame shows the support's screen height (phone 844, desktop 990, tablet 1024): draw the screen as it first
  appears.
- **Size**: at most **512 KB** of UTF-8 per support. A heavier document is refused whole (`mockups.error.tooLarge`),
  and a stored one that is too heavy shows "Maquette trop lourde" instead of the frame.
- **Styles**: a `<style>` block in the head and `style` attributes. The charte's tokens come first, as CSS variables
  named after the tokens, and the page uses them rather than raw values (Koklo's check reads the colours and fonts):

  ```css
  :root {
    --prune: #4a2545;
    --creme: #fbf6f1;
    --encre: #1d1b1f;
    --font-titres: "Fraunces", Georgia, serif;
    --font-texte: "Inter", system-ui, sans-serif;
  }
  ```

- **Fonts**: name the charte's fonts by their own name (`"Fraunces"`, `"Inter"`). The frame loads nothing: the window
  hands it the faces of the free fonts the document names (KO-705), latin and latin-ext, upright, in every weight. Never
  load a font yourself: an `@import` or an external `url()` is removed.
- **Images**: only images carried inside the document (`data:image/png`, `jpeg`, `gif`, `webp`, `avif`) and inline
  `<svg>` (icons: `<symbol>` and `<use href="#icon">` are kept). No external URL.
- **Links**: `href` only to an anchor of the same document (`#total`). A link to another screen is `data-goto`.
- **Forms**: fields, buttons, selects and labels are drawn as they are; a form has no `action` and submits nowhere.

### Keys Koklo reads

| Attribute | On | Used by |
| --- | --- | --- |
| `data-k="cta"` | every meaningful element: a key unique in the document, kebab-case (`field-phone`, `total`) | Retouche's inspector (KO-807), Marie's pinned words (KO-809), the check |
| `data-criterion="F-007.2"` | the element that satisfies an acceptance criterion of the screen's features | the check: each criterion has its element (KO-803) |
| `data-state="error"` | an element drawing one of the states to code (`error`, `empty`, `loading`…) | the check: each state is drawn (KO-803) |
| `data-goto="S-06"` | an element that leads to another screen | "Jouer" plays the journey (KO-806) |

Other `data-*` and `aria-*` attributes are kept as they are.

## What the sanitizer removes

Every document is sanitized before Koklo stores it, and again before a screen renders it (a document pushed through
git is read as it is). The sanitizer is `sanitizeDocument` in `modules/mockups/src/domain/sanitize.ts`: it parses the
page as a browser does and writes back only what its allow lists keep, and the revision's `removed` says what went.

- Dropped with their content: `<script>`, `<noscript>`, `<template>`, frames (`<iframe>`, `<frame>`, `<portal>`),
  `<object>`, `<embed>`, `<applet>`, `<link>`, `<base>`, `<audio>`, `<video>`, MathML, SVG's `<foreignObject>`,
  `<image>` and animations.
- Unwrapped (the element goes, its content stays): any element the allow list does not know (`<custom-card>`).
- Attributes: every event attribute (`onclick`, `onload`…), `<meta http-equiv>`, any attribute not on the element's
  list, a form's `action`, a link to anything but an anchor, an image that is not carried inside.
- CSS: `@import`, any `url()` that is not a `data:` image or font, quoted URLs
  (`image-set("https://…")`), `expression()`, `behavior` and `-moz-binding`.

Sanitizing twice changes nothing.

## How the frame renders it

The frame is the second lock, whatever the sanitizer let through (`modules/mockups/src/ui/render/`):

- an `iframe` with `sandbox=""` (neither `allow-scripts` nor `allow-same-origin`: no script, an opaque origin, no form,
  no popup) and the document in `srcdoc`;
- first in its head, the policy
  `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; form-action 'none'; base-uri 'none'`:
  the frame fetches nothing from anywhere, Koklo's origin included, not even the fonts, which the window reads and
  hands over as `data:` URLs;
- inside the support's frame (phone, browser with its bar and the page's address, tablet), scaled to the canvas,
  never cropped, with the mockup's own colours in the dark theme.
