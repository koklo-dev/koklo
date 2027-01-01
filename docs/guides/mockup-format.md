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
design/mockups/v0.2.0/S-14.yaml        S-14 as it changes for v0.2.0 (KO-810), with evolution: "0.2.0"
design/mockups/v0.2.0/S-14/phone.html  its documents, every support of that revision
```

A screen changed for a later version (ADR 0003) keeps that version's mockup in the version's own folder: its yaml says
`evolution: "0.2.0"` (a file in a version folder that does not is refused), and the revision holds every support, the
ones not redrawn copied from the mockup it follows. Read at a version, a screen's mockup is the one of the highest
version folder at or below it, else its own; the screen's own files stay the mockup of the version the screen is
planned for. The Design decides the version (`design.markScreenDrawn`): once a screen's version is locked (its Design
frozen, or signed), a retouch is drawn for the next open version.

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
check:                   # Koklo's check (KO-803), computed when the revision is saved
  lines:
    - { id: charte, status: passed }
    - { id: "criteria:F-007", status: passed, count: { done: 4, total: 4 } }
    - id: states
      status: warning
      count: { done: 0, total: 1 }
      items: [{ value: téléphone mal écrit, kind: message }]
validated:               # the client's last validation (KO-808)
  by: 22222222-2222-4222-8222-222222222222
  at: 2027-02-06T10:00:00+01:00
  revision: 2            # the revision she validated
  supports: [phone, desktop]   # the supports she saw it on
```

- `revision` starts at 1 and grows by one at every push, drawing by Koklo or retouch. The yaml always describes the
  current revision; git keeps the earlier ones.
- `supports` lists the supports drawn, one document each. A revision that redraws only the phone keeps the computer's
  document of the revision before, and lists both.
- `address` is optional: left out, the browser frame shows no address (KO-1229 gives the project one).
- `validated` is written by the client's "Valider l'écran" (`mockups.validate`, KO-808) and kept when a later revision
  is saved: the screen stands validated by her only while `validated.revision` is the current revision (a retouch
  sends it back to review, then to her). Agents never write it.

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
| `data-criterion="F-007.2"` | the element that satisfies an acceptance criterion of the screen's features: the feature, a dot, the criterion's position in it from 1 (several separated by spaces) | the check: each criterion has its element (KO-803) |
| `data-state="telephone-mal-ecrit"` | an element drawing one of the sheet's states to code: the state's name as the sheet writes it, or as a slug (lower case, no accent, words joined by `-`) | the check: each state is drawn (KO-803) |
| `data-goto="S-06"` | an element that leads to another screen | "Jouer" plays the journey (KO-806) |
| `data-component="Bouton principal"` | an element drawn as one of the charte's components, by its name (optional) | the Retouche tab shows it and gives an element another component (KO-807) |

Other `data-*` and `aria-*` attributes are kept as they are.

## Koklo's check

Every revision is checked when it is saved (`checkMockup` in `modules/mockups/src/domain/check.ts`, pure) and the
result is stored with it (`check`, read by `mockups.check` and `mockups.mockup`). One line per rule, `passed` or
`warning`; a warning never blocks anything, it tells the team what to look at.

| Line | Passed when |
| --- | --- |
| `charte` | every colour is one of the charte's, or derived from one: lighter, darker or see-through (in OKLCH it keeps the colour's hue, within 30°, and never has more chroma than it, plus 0.02), or a grey (chroma below 0.025: white, black, the inks' greys); and every font family is a charte font or its fallback, generic families aside (`serif`, `system-ui`…). A warning lists each colour (`#rrggbb`) or font with the selector that uses it (the rule's, or `[data-k="…"]` for a `style` or `fill` attribute) and the support. `nocharte` when the Design has none. |
| `criteria:F-007` | one line per feature of the screen: each of its criteria has an element marked `data-criterion`, on any support. A warning counts them ("3 critères sur 4") and names the missing ones. |
| `texts` | only when the sheet lists exact texts: each is written in the mockup (on any support; whitespace and no-break spaces aside, a text split by a tag still counts). |
| `states` | only when the sheet lists states to code: each is drawn with `data-state`, on any support. A state written `Message « … »` (or only in guillemets) is a message the screen shows: "Le message « téléphone mal écrit » n’est pas dessiné". |

Whether a text is cut or overlaps another is measured by the browser, not stored: the canvas renders a hidden copy of
each support's document (same document, same policy, `sandbox="allow-same-origin"` and still no script, so the window
can read its layout), and adds the line "Aucun texte coupé ni chevauché, sur les deux supports" or the elements at
fault, outlined on the canvas while the line is hovered. A text is cut when it leaves a box that clips it (`overflow`
other than `visible`, an ellipsis) or the page's width; two texts overlap when their lines cover each other by more
than 3 px each way.

## Drawing with a local agent (KO-804)

The team launches the drawing of a screen on one of its agent tokens ("Lancer le dessin", `mockups.startDrawing`); the
agent, signed in with that token over MCP:

1. finds the screens waiting for it: `mockups_drawings`;
2. reads the screen's sheet, its current mockup and the drawing instructions: `design_brief` (or
   `koklo design pull S-05`, which writes `brief.md`, `instructions.md` and the current `<support>.html` to
   `.koklo/screens/S-05/`);
3. reports its steps as it goes: `mockups_reportDrawing` with the whole list each time, each `done`, `current` or
   `next` (the team sees them live; 30 minutes without a report and the session shows as silent);
4. sends one document per support: `koklo design push S-05` (the files pull left, or `--phone phone.html --desktop
   desktop.html --tablet tablet.html`) or `mockups_push`. The push saves a new revision, prints what the sanitizer
   removed and Koklo's check; fix its warnings and push again.

The instructions (`mockups.instructions`, `modules/mockups/src/domain/instructions.ts`) repeat this guide's rules for
the supports the project keeps.

## Retouching a screen (KO-807)

A drawn screen is retouched from the Retouche tab, where the team selects an element (its `data-k`) on the canvas:

- **By hand**, `mockups.retouch`: the element's text (an input's `value`; refused for an element holding several
  texts), its component (`data-component`, and the component's look as inline style when the charte sets one: fill,
  text colour, size and weight, radius, height, inline padding), its margin above (an inline `margin-top` in the
  support's px, on the support shown). The text and the component change on every support whose document holds the
  element. The documents go through the sanitizer and Koklo's check again, as a new revision "retouched by" the
  person.
- **By the agent**, `mockups.askRetouch`: a drawing session carrying the request, the element selected and the
  revision it starts from (`retouch` in `mockups_drawings`), for one of the person's local agents, which starts from the
  current documents, changes only what is asked and pushes; or Koklo, which draws the new revision at once from the
  current one.

Either way the screen is "À relire" again, one with the client or validated included: she validates the new revision.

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

The frame is the second lock, whatever the sanitizer let through (`MockupFrame` in `core/ui/src/mockup/`):

- an `iframe` with `sandbox=""` (neither `allow-scripts` nor `allow-same-origin`: no script, an opaque origin, no form,
  no popup) and the document in `srcdoc`;
- first in its head, the policy
  `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; form-action 'none'; base-uri 'none'`:
  the frame fetches nothing from anywhere, Koklo's origin included, not even the fonts, which the window reads and
  hands over as `data:` URLs;
- inside the support's frame (phone, browser with its bar and the page's address, tablet), scaled to the canvas,
  never cropped, with the mockup's own colours in the dark theme.

The hidden copy the canvas measures (KO-803, `layout-probe.tsx`) is the only other place a document renders: the same
`srcdoc` and policy, off-screen, `inert`, hidden from assistive technologies, with `sandbox="allow-same-origin"` and
nothing else. Without `allow-scripts` no script, event handler or `javascript:` URL can run in it, so its origin gives
the document nothing (it fetches nothing either): it only lets the window read the copy's layout.
