# Interface rules

These rules come from the mockup finishing pass. They apply to every app, Koklo's own and the community's. The
components in `@koklo/ui` already apply them: using them is how you follow them. Quoted texts are the French
interface texts from the mockups; the English catalog translates them.

## Tone and form

- Simple, efficient, straight to the point, in the manner of Apple. Short sentences, no jargon.
- Every text goes through the message catalogs (`fr.json` is the reference, `en.json` follows).
- High-contrast light mode: tinted background, raised white surfaces. Every screen also has a dark mode.
- One color per app. Purple is reserved for Koklo, the agent.

## Desktop and windows

- Fixed dock and floating top bar; in full screen they hide in the edges and come back when the mouse comes near or
  keyboard focus reaches them.
- **One window, one block** (decided by Jo on 22/12/2026; see below). An app's sidebar, its content and its contextual
  pane are columns of one window, as in any desktop app, never separate floating blocks. Koklo is the one exception:
  it is always a floating panel of its own, never set inside a window.
- **Content takes the window's whole width.** A screen does not cap its page at 720, 800 or 960 px: tables, cards and
  text run to the window's edge (minus its padding). Only a form's fields may keep a readable width.
- **Window lights show what they do**: 20 px lights, each with its glyph (green: arrows for full screen, yellow: minus
  for the dock, red: a cross to close, purple: Koklo's k for Koklo beside). A plain dot is not enough.
- Everything works with the keyboard alone and a screen reader (WCAG 2.2 AA): visible focus in light and dark, focus
  back to the opener when a window or panel closes, news said through the live region, targets of 24 px or more.
- No padlocks: every app opens. Before its step, it says what it will be for and what is needed first, with a button
  to the app that unlocks it.
- The breadcrumb does not go down to the open item when the window's sidebar already shows it.

### One window, one block

The first builds followed the boards: the app's sections in a floating left bar beside the window, Koklo and other
contextual panels as more floating blocks. In use it was confusing, and worse when one window overlapped another: the
bar showed the front app's sections next to a window that was not theirs. The rule:

- The sidebar is inside the window (`@koklo/shell` draws it from the manifest's `sidebar`): tinted column on the start
  side, the app's tile and name at the top, at the height of the title bar. It moves, resizes and overlaps with its
  window. In a narrow window it keeps its icons and hides the words.
- A screen's contextual panel (a detail, comments, a preview) goes in the window's end column with `<WindowPane>` from
  `@koklo/shell`, never in a `position: fixed` block or a layer over the desktop. The content shrinks to make room for it.
- **Koklo always floats.** Koklo (its side panel, the small window, beside a window with the purple light, or an app's
  "Prepare with Koklo") is a floating panel of its own, with its gap and its shadow: it is the one floating block, which
  is how people tell the agent from the apps. Never put Koklo in `<WindowPane>` or join it to a window.

**The boards are older than this rule.** The `Fin*` boards in `docs/screens/` still draw the floating left bar, the
gap and plain dots. When a sprint builds or checks a screen against its board, the rule wins over the board: build the
window as above, and declare the parts that move as a `drift` region in `docs/screens/index.json` with
`"ticket": "one-window-rule"` (or `"full-width-rule"` for content that now runs to the window's edge) and the reason,
so the comparison reports the gap instead of hiding it. A block that a
rule only moved (by 40 px at most) can instead stay compared, with a `shift` giving where it now stands; no other
ticket may shift a region. Say it in the
pull request ("Visual check: drifts from the boards because of the one-window rule: …"). The drifts close when the boards
are redrawn.

## Lists

- List model: the window's sidebar lists the groups; the first screen is the table of groups; a click opens the table of the
  group's items; then the item sheet.
- Shared search at the top right ("/"), results in a table with a Group column; with no result, "Demander à Koklo"
  (ask Koklo) and "Effacer" (clear).
- Pagination at the bottom of every table: 10 per page (25 or 50 in dense tables), "11–20 sur 24" on the left,
  7 page numbers at most, current page in black. No infinite scroll; conversations and the journal load
  "Plus ancien" (older) in batches of 20.
- A Version column and a "Prévu pour" (planned for) filter wherever items are versioned; New, Changed and Retired
  badges.

## Icons

- Reserved for what does not change: apps, fixed entries ("Environnements").
- No icon for what is created or generated: groups, features, idea pages, individual environments.

## Koklo, the agent

- Koklo proposes, the person decides: every proposal can be kept, edited or dismissed, with "Pourquoi Koklo le
  propose" (why Koklo proposes it).
- "L'essentiel" (the essentials) by default, "Complet" (complete) on request. Koklo says what it left out and what it
  needs to know.
- Koklo answers in the person's language.

## Client side

- The client sees no version number, no sprint and no jargon: "Dans cette version" (in this version), "Prévu plus
  tard" (planned later), "Prochaine étape" (next step).
- A client request goes "to the team", never to a named person; an answer is signed by whoever answers.
- The client validates the Functional deliverable (by group) and the screens; everything else is summarized for
  information.
