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

- Fixed dock; floating top and left bars; in full screen they hide in the edges and come back when the mouse comes
  near or keyboard focus reaches them.
- Everything works with the keyboard alone and a screen reader (WCAG 2.2 AA): visible focus in light and dark, focus
  back to the opener when a window or panel closes, news said through the live region, targets of 24 px or more.
- No padlocks: every app opens. Before its step, it says what it will be for and what is needed first, with a button
  to the app that unlocks it.
- The breadcrumb does not go down to the open item when the left bar already shows it.

## Lists

- List model: the left bar lists the groups; the first screen is the table of groups; a click opens the table of the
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
