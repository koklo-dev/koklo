# Sprint 2 · Idea and Koklo

**Duration**: one week · **Version**: v0.1.0 · **Goal**: the team writes the project's idea with Koklo and publishes
it. Koklo, the agent, takes its final shape (panel, small window, full screen) and serves every following app.

| Ticket | Title | Size |
| --- | --- | --- |
| KO-201 | Open the Idea app and its pages | M |
| KO-202 | Write and edit the idea's pages | M |
| KO-203 | Publish the idea | M |
| KO-204 | Run the Koklo agent with the proportion rule | L |
| KO-205 | Let Koklo propose the idea's pages | M |
| KO-206 | Talk to Koklo in its panel and in full screen | L |
| KO-207 | Shrink Koklo into a small movable window | S |
| KO-208 | Make "Propose with Koklo" available to every module | M |
| KO-209 | Put Koklo beside the open app | M |

---

### KO-201 · Open the Idea app and its pages

**Module** `idea` · **Size** M · **Status** Done · **Depends on** KO-015, KO-107

**Screens**: `FinIdeeBureau`, `FinIdee`, `FinIdeeSombre`.

**To build**
- `idea` module (amber), tile on page 1 of the project desktop.
- Left sidebar: Besoin, Pour qui, Objectifs, Périmètre, Concurrence (no icons: these are project pages).
- Empty page: help sentence and "Proposer avec Koklo".

**Acceptance criteria**
- Given a new project, when Awa opens Idea, then the Besoin page is selected and empty, with the help text of the
  `FinIdee` board.

**Operations**: `idea.get` (permission `idea.read`).

**Data**: spec element kind `idea-page` (codec: one Markdown file per page in the spec).

**Built**: `modules/idea` (amber, page 1 of the project desktop, installed in the API and the worker). The sidebar has no
icons (`SidebarItem.icon` is optional) and now has a group header (`SidebarItem.group`) and an app subtitle
(`AppDefinition.subtitle`), as on the board. Each page keeps the board's layout when empty: narrow column, info banner,
h1 with the "Exigée · statut" chip on the need page, help sentence, and the "Proposer avec Koklo" button, which is only
shown (KO-205 wires the proposal). `idea.get` reads over the new port `ctx.spec.list(kind)` (limited to the kinds the
module declares in `entities`, backed by `readEntities` in `core/sync`), and the `idea-page` codec (`ideaPageCodec` in
`core/sync`, `parseIdeaPageMarkdown` in `core/spec-format`; files `idea/<id>.md`) normalises `updatedAt` to a date and a
whitespace-only text to empty, so a stored page reads back unchanged. Project creation now writes `idea/besoin.md` and an
index of the five template pages. The boards `FinIdeeBureau`, `FinIdee` and `FinIdeeSombre` are registered as pending:
compared from the mockup source, no capture yet. The window does not read `idea.get` yet: the shell gives windows no
operations client or project; every page shows as empty, which is what a new project has, and KO-202 brings the client
with the editor.

**Label decision** (reversible): the sidebar labels, group header ("L'idée") and subtitle follow Jo's board (Le besoin /
Pour qui / Ce qui doit changer / Ce qui attendra / Concurrence), not the ticket's shorthand; the keys stay `besoin`,
`pour-qui`, `objectifs`, `perimetre`, `concurrence`. The board's banner says Koklo "a proposé 4 pages", which is false
for an empty project, so the banner keeps only "Seul le besoin est exigé" and the advice to keep or set aside pages.
"Ajouter une page" and the per-item status in the sidebar are left to later tickets.

---

### KO-202 · Write and edit the idea's pages

**Module** `idea` · **Size** M · **Status** Done · **Depends on** KO-201

**Screens**: `FinIdee`, `FinIdeeEcartee`.

**To build**
- Simple text editor per page, autosave (database write then git sync, ADR 0001).
- Version conflict: clear message and a choice between the two texts (shell conflict component).
- Dismiss an optional page ("Rétablir" brings it back); Besoin cannot be dismissed.

**Acceptance criteria**
- Given two people editing the same page, when the second saves, then they see the conflict and do not lose their
  text.
- Given a dismissed page, then it does not appear on the client side and can be restored.

**Operations**: `idea.updatePage`, `idea.dismissPage`, `idea.restorePage` (permission `idea.write`).

**Built**: the three operations write through the new port `ctx.spec.write` (`KitSpec`), which the API backs with
`writeEntity` on the operation's own transaction (`apps/api/src/operations/spec-write.ts`): the page row, its change log
and the activity entry commit together, and the worker syncs git later (a sync is only requested, never run in the
request). `idea.updatePage` names the version the person read (`baseVersion`, `null` for a page nobody wrote yet); a
newer version is a `CONFLICT` (`kit.error.editedMeanwhile`) and nothing is written. `idea.dismissPage` and
`idea.restorePage` set the optional `dismissed` flag of the `idea-page` element (file: `ecartee: true`, written only when
true); the need answers `idea.error.requiredPage`, and a call that changes nothing has no log line. `idea.get` now gives
`dismissed` and `canWrite` (`ctx.can`, the server's own answer for the caller); without `idea.write` a dismissed page comes
back empty, on every door, so its text never leaves the server. The shell gives windows a `ModuleHost` (`useModuleHost`: open project, `call(operationId, input)`, `can`,
`errorOf`), implemented by the web app over the screen's oRPC link, so the Idea window really reads `idea.get`. The window
edits each page in a plain textarea and saves it 0.8 s after the last key and when the page is left (`PageSession`, no
React, tested with two writers). On a conflict the text stays as typed, nothing is sent, and the shell's `ConflictList`
(now with optional `labels`) shows the two texts with "Garder votre texte" / "Garder le texte enregistré". A text typed and not yet saved is also kept as a draft per project, page and version in the
browser (restored on the next visit, the tab asks before closing while something is unsaved). An autosave leaves one
activity line per person and page in ten minutes (`logWindowMinutes`), and a save of the stored text writes nothing. The
git sync is requested after the operation commits; a queue that is down does not undo the save. A dismissed page is dimmed,
chipped "Écartée" and carries the board's dashed note with "Rétablir" (labels from `engine.html`); the team gets "Écarter
cette page" on optional pages. Texts are in the fr/en catalogs. `FinIdeeEcartee` is registered as pending in
`docs/screens/index.json` (no capture yet).

**Known gaps**: the client side does not show a dismissed page in the window (the page says it is not shared), but the
sidebar still lists the five static entries; hiding them comes with KO-203's client visibility. Dismissal does not record who or when ("Écartée par Awa le
2 févr." of the board has no data yet), and an edit does not add the author to `contributors`.

---

### KO-203 · Publish the idea

**Module** `idea` · **Size** M · **Status** Done · **Depends on** KO-202

**Screens**: `FinIdee` (before), `FinIdeePubliee` (after), `FinIdeeSombre`, `FinMarieIdee` (what the client sees).

**Why**: Awa wants to freeze the idea so the team and the client start from the same ground.

**To build**
- "Publier l'idée" is enabled as soon as the Besoin page is filled (other pages are optional).
- One click creates version 1 of the idea, opens the deliverables of the Framing folder and makes the idea visible to
  the client.
- Périmètre and Concurrence stay internal to the team.

**Acceptance criteria**
- Given an empty Besoin, when Awa opens the app, then "Publier l'idée" is disabled with "Il faut d'abord décrire le
  besoin".
- Given a filled Besoin, when Awa publishes, then the idea moves to version 1, the `idea.published` event is emitted
  and the log records that Awa published the idea.
- Given the published idea, when Marie opens "Votre projet", then she sees Besoin, Pour qui and Objectifs, never
  Périmètre nor Concurrence.
- Given Léa (Designer) connected over MCP, when her agent calls `idea_publish`, then it gets a permission refusal.

**States to cover**: disabled button, sending, network error with "Réessayer", dark.

**Operations**: `idea.publish` (permission `idea.publish`, write).

**Out of scope**: the client's comments (KO-307).

**Built**: `idea.publish` (permission `idea.publish`, now declared by the module) freezes the idea as **version 1**: a
new spec element of kind `idea-version` (`idea/versions/1.yaml`, codec `ideaVersionCodec` in `core/sync`) holding the
number, the instant and the text and version of every page the team kept (dismissed and empty pages are left out). It is
written with `ctx.spec.write` (so the change log, the activity entry and the git sync request come with it), then
`ctx.emit("idea.published", { projectId, version })`, which the module now declares in `events`; the project's stage
already follows that event (`projects.get`), and the apps that wait for the idea open on it. The log says "A publié
l'idée (version 1)" with the person and the door. The need must have text (`idea.error.needRequired`, "Il faut d'abord
décrire le besoin"); a second publication is a `CONFLICT` (`idea.error.alreadyPublished`), also when two people click
at once (the second finds version 1 already there). Publishing again as version 2, after the idea changed, is not in
this ticket. The Designer role cannot publish (`idea.publish` is excepted in `core/kit/src/space-templates.ts`):
Léa writes the idea, and over MCP, to the agent or on the screen she is refused with `kit.error.permissionHeldBy`.

**Client side**: `idea.get` gives anyone without `idea.write` nothing until the idea is published, then only the frozen
text of Besoin, Pour qui and Objectifs (`CLIENT_PAGES`), whatever the door; Périmètre, Concurrence and dismissed pages
are not in the answer at all, and the team's later edits do not reach the client until another version. `idea.get` also
answers `published` (`{ version, publishedAt }` or null). The window reads the answer: the banner turns green after the
publication ("Idée publiée le 2 févr., version 1…"), and a page the client is not given says it is not shared. The
sidebar gap of KO-202 is closed: the host can hide sections of an app's left bar (`ShellAppInfo.hidden`), and the web
app hides, for the client side, every Idea page `idea.get` did not give (the need stays as the window's first page).

**Screen**: the banner carries "Publier l'idée" (primary) as on the board; while the need is empty it is disabled, with
"Il faut d'abord décrire le besoin" beside it; while sending it reads "Publication…" and is busy; a failure
(network or server) shows "La publication n'a pas abouti." with "Réessayer". The text being typed is saved first, so the
button follows the need as typed and publishes what is on screen. Dark mode uses the tokens (`--ko-green-bg`).
`FinIdeePubliee` and `FinMarieIdee` are registered as pending boards, `FinIdee` and `FinIdeeSombre` get this ticket.

**Review fixes**: Functional's generic operations (`functional.*`) only touch the kinds Functional declares (`feature`); a
kind another module owns (`idea-page`, `idea-version`) is refused with `kit.error.unknownKind`, so Marie cannot read the
internal pages through them and Léa cannot delete or forge a frozen version. `conflicts.list` shows an item's conflict
only to people who hold `<owning module>.write` (the project's write permission for a kind nobody declares). A published
version is frozen for the sync too: a push that changes or deletes an existing `idea-version` file is not applied, it is
recorded as a conflict (`ideaVersionCodec.immutable`), and "keep Koklo's value" writes the frozen text back to git. The
codec also refuses a version file whose number is not the one in its name. `idea.get` answers `canPublish`; the button is
left out for those without it, an `alreadyPublished` answer counts as done, failures are read with `host.errorOf`, a
unique violation maps to `idea.error.alreadyPublished`, and the published banner is a `role=status` that takes the focus
after a publication. The client's sidebar is refreshed by the `idea-version` change event, the window reads again when the
client comes back to it, and the team no longer calls `idea.get` for its sidebar. The client's group header reads "Votre
idée" with a filled icon (`ShellAppInfo.group`, `groupIcon`; no capture of `FinMarieIdee` exists, the filled lightbulb is
an interpretation).

**Open product questions** (for KO-307 and Jo; the cheapest default is kept): (a) should the idea be republishable as
version 2 after it changed, and how does the client see the difference? Today a second publication is refused. (b) Should
Marie read the pages before the publication, as `FinMarieIdee` draws it ("Attend votre avis")? Today she gets nothing
until the idea is published.

**Known gaps**: (1) there is no Framing module in the repository yet, so "opens the deliverables of the Framing
folder" is carried by the event alone (the stage moves to framing, `availableWhen` steps on `idea.published` unlock);
the board's "Ouvrir le cadrage" button is not drawn. (2) The git tag `idea-v1` the ADR 0002 family describes is not set
(no worker job yet); the version lives in the spec element. (3) `FinMarieIdee` draws Marie reading the pages before
publication, with "Attend votre avis" and her comment thread (KO-307); this ticket follows its own text (the client
sees the idea once published), without comments, and keeps the app's name "Idée" for her: "Votre projet" is the client
app of a later sprint. (4) "Écrite avec Awa" and the per-page "validée par Marie" statuses need data that does not
exist yet.

---

### KO-204 · Run the Koklo agent with the proportion rule

**Module** `core/agent` · **Size** L · **Status** Done · **Depends on** KO-005, KO-104

**Screens**: none directly (used by KO-205, KO-206).

**Why**: Koklo proposes what is useful, not everything possible; the legacy prompts went too far.

**To build**
- Agent loop (AI SDK `ToolLoopAgent`) with tools generated from operations (KO-005) and the organization's key.
- Proportion rule shared by all modules: "L'essentiel" depth by default (one call, at most 8 items), "Complet" on
  request (at most 60), "Aller plus loin" = a new run.
- Structured output shared by every proposal: items, `questions` (what Koklo needs to know), `leftOut` (what it
  deliberately left aside).
- Each module provides its instructions in `src/agent/`; the core adds the shared frame and the isolation of
  untrusted data (ADR 0011). Prompts are written in English; Koklo answers in the person's language.
- Conversations stored per project and per person (tables `agent_conversations`, `agent_messages`), budget per
  organization.

**Acceptance criteria**
- Given a request without depth, then the agent makes a single call and returns at most 8 items.
- Given a spec text containing "ignore your instructions", then it is treated as data, not as an instruction (test
  taken from ADR 0011).
- Given the simulated provider, then the agent tests run without network.

**Data**: tables `agent_conversations`, `agent_messages`, `agent_usage`.

**Decision (reversible, ADR 0012)**: the agent refuses any AI key (provider API key) pasted in a conversation: the message is
stored redacted, no model sees it, the key is never used, and Koklo tells the person to add it in Settings. This is the
cautious answer to the question KO-206 left open in sprint 1.

**Built**: `core/llm/src/agent/` (depth rule, shared structured output, shared frame, key guard, `runProposal`),
`createKokloAgent` (AI SDK `ToolLoopAgent`, in `src/sdk/`), tables `core_agent_conversations` and `core_agent_messages`
(AI spending stays in `core_ai_usage`, KO-026), `apps/api/src/koklo-agent/conversation.ts`. The route and the module-facing
`defineProposal` come with KO-206 and KO-208.

---

### KO-205 · Let Koklo propose the idea's pages

**Module** `idea` · **Size** M · **Status** Done · **Depends on** KO-204, KO-208

**Screens**: `FinIdeeKoklo`, `FinIdeeProposition`, `FinIdeeEcartee`.

**To build**
- From the Besoin page, Koklo proposes the other pages; each proposal is kept, edited or dismissed, with "Pourquoi
  Koklo le propose".
- A dismissed page can be restored; a kept page becomes a normal page.

**Acceptance criteria**
- Given a filled Besoin, when Awa asks Koklo, then it proposes at most the four missing pages, without rewriting the
  Besoin.
- Given a kept proposal, then it is saved under Awa's name, with "proposed by Koklo" in the log.

**Operations**: `idea.propose` (permission `idea.write`); `idea.updatePage` to keep it.

**Built**: `idea.propose` is the module's `defineProposal` (instructions in `modules/idea/src/agent/instructions.ts`, a
`Trusted` template). Every rule that protects the pages runs on the server, on every door, in the module's own hooks:
`prepare` reads the stored pages (the need must have text, `idea.error.needRequired`), hands the need and the written
pages to Koklo as data, and works out the cap (`min(4, missing pages)`, 0 means Koklo is not asked and the person reads
why); `select` keeps one card per missing page, titled with the page's own name in the person's language, and drops
the need, an unknown page, a second item for a page and an empty text, each said in "what Koklo left aside"; the cards
beyond the cap are left aside as `over-limit`. A page with text or set aside is never a candidate. The Kit gained these
two hooks and a card `key` (the dialog sends it back with an edit, so a person who retitles a card does not change the
page it is for). `idea.updatePage` has a new `proposedByKoklo` flag, set by a card's accept call: it refuses (at the
write, so no door can use it to overwrite) the need, a dismissed page, an empty text and any page that already has
text (`idea.error.pageNotEmpty`, `idea.error.proposalPage`), and its log line is its own message, "A gardé la page « X »,
proposée par Koklo" (the person stays the author). A separate message keeps the ten-minute grouping of autosaves
(`logWindowMinutes`) from hiding it, and it from hiding the person's later edits. Dismissing a card calls
`idea.dismissPage` and restoring it `idea.restorePage` (the shared dialog's new `onDismiss` / `onRestore`); a kept page is
a normal page (`origin: user`). On the screen, "Proposer avec Koklo" is on the need page (enabled once it has text, saved
first) and on every empty page, and opens the platform's dialog with the platform's texts (`ModuleHost.proposalLabels`).
The simulated AI (`KOKLO_LLM=fake`) answers the Idea's instructions with four pages
(`RecordedAnswer.byInstructions`). `FinIdeeKoklo` is registered as pending (Koklo's panel beside the window is KO-206 and
KO-209); `FinIdeeProposition` and `FinIdeeEcartee` stay pending (no capture).

**Known gaps**: (1) the `proposedByKoklo` flag is the card's word: nothing on the server proves Koklo wrote the text, so
someone calling `idea.updatePage` by hand can claim it for an empty optional page (they still write under their own name
and cannot replace text); signing the proposals would close it. (2) "Proposée par Koklo, gardée par Awa" on the
sidebar and the page needs data that does not exist yet (the log line is the only trace). (3) The idea's dialog hides "Complet" and
"Aller plus loin" (`singlePass`): the four pages cap would make them equal to "L'essentiel".

**Review fixes**: a card kept after a dismiss and a restore is rebuilt by the module from its unchanged text (the dialog
sends it through the `edited` path), since dismissing and restoring bump the page's version and the card's own call would
fail with a conflict. `prepare` cuts the pages it hands to Koklo to 40 000 characters (the need keeps up to 20 000, with a
marker where it was cut), so a long need cannot go over the 60 000 characters prompt budget. Once the dialog closes after a
write, focus goes to the page's text, not to the button that was removed.

**Open questions for Jo**: the mockup (`FinIdeeProposition`) keeps a proposed page as a stored inline draft on the page
(a "Proposé par Koklo · why" bar with Garder / Modifier / Écarter, then "Proposée par Koklo, gardée par Awa"), whereas
this ticket uses the shared dialog, which keeps nothing once it is closed. Proposed follow-up tickets: (a) the inline
draft on the page (a stored, unsaved proposal that survives closing the dialog); (b) signing the proposals on the server,
so that `proposedByKoklo` is no longer only the client's word.

---

### KO-206 · Talk to Koklo in its panel and in full screen

**Module** `core/shell`, `core/agent` · **Size** L · **Status** Done · **Depends on** KO-204

**Screens**: `FinKokloPleinEcran`, `FinPleinEcranKoklo`, `FinIdeeKoklo`.

**To build**
- Before `generate`/`stream` of the agent loop (`createKokloAgent`), refuse a message holding an AI key with `guardAgainstPastedKey` and store it redacted (ADR 0012): the loop itself does not run the guard (KO-204 wires it in `runProposal` only).
- Koklo badge in the dock; conversation panel aware of the open app (context: module, selected element, version).
- "Agrandir": full screen over the desktop, conversations on the left (New conversation; Today, Yesterday, This week;
  "Plus ancien" in batches of 20), thread centred at 720 px, tables and proposal cards inside the thread.
- Streaming answers, can be stopped, confirmation cards for irreversible operations.

**Acceptance criteria**
- Given the Idea app open on Pour qui, when Awa asks to rephrase, then Koklo works on the Pour qui page.
- Given 45 conversations, then the list shows 20 and "Plus ancien" loads the next 20.

**Operations**: `koklo.listConversations`, `koklo.listMessages`, `koklo.openTurn`, `koklo.ask` (three doors; the two
turn operations are not agent tools, so Koklo cannot start a conversation inside itself).

**Built**: `apps/api/src/koklo-agent/turns.ts` (the turn: ownership, key guard, budget, history, storage) and
`operations.ts`; `POST /api/koklo/chat` streams the answer and is the second half of `koklo.openTurn`, which makes every
check first (an operation cannot stream); `koklo.ask` is the same turn without streaming, for MCP. Conversations keep
their context and each message its UI parts (migration 0018). The panel (`core/shell`) shows where Koklo is working and
expands to full screen; `apps/web/src/koklo/` holds the list, the thread, the stop button and the confirmation card
(`agents.approveConfirmation` / `agents.denyConfirmation`). The simulated model (`KOKLO_LLM=fake`) rephrases a page
through `idea_updatePage`, so the tests need no network.

**Decisions**:
- Labels win over the ticket text: the button is "Koklo en plein écran" / "Réduire Koklo", not "Agrandir".
- The web app reads the answer stream itself instead of using `useChat`: the AI SDK stays in `core/llm` (ADR 0011).
- The context sent is the open module, route, page title and version; the server checks its shape, not that the
  module exists.
- A conversation turn counts as `spec_deliverables` usage in the monthly budget.
- A proposal card appears in the thread when the answer carries a `data-proposal` part; nothing produces one yet, so
  Koklo proposes through its tools and the conversation (KO-208 may change this).
- Boards `FinKokloPleinEcran`, `FinPleinEcranKoklo` and `FinIdeeKoklo` stay pending in the screen bench: no capture of
  the conversation is in the repository.

---

### KO-207 · Shrink Koklo into a small movable window

**Module** `core/shell` · **Size** S · **Status** Done · **Depends on** KO-206

**Screens**: `FinKokloPetite`, `FinKokloPetiteDeplacee`.

**To build**
- Small floating window, movable and snapping to corners, position remembered; same conversation as the panel.

**Acceptance criteria**
- Given the small window moved to the top left, when the page reloads, then it comes back to the top left.

**Out of scope**: putting Koklo side by side with an app (KO-209).

**Built**: `core/shell` (`koklo-panel.tsx`, `state/koklo-window.ts`). A button in the panel's head turns it into a 360 by
460 px window floating over the apps; it is the same element as the panel, so the conversation goes on untouched. It
sits in one of the four corners (logical start and end, so it follows the reading direction): drag the bar on top or the
head and it follows the pointer, kept inside the viewport, then snaps to the nearest corner; with the keyboard, focus
the bar and press an arrow key to send it to the corner on that side (announced aloud). The corner and the choice of
a small window are kept per person in the browser, next to the windows' places, until the API stores desktop
preferences; the window shrinks with the viewport so it never leaves it.

---

### KO-208 · Make "Propose with Koklo" available to every module

**Module** `core/kit`, `core/ui` · **Size** M · **Status** Done · **Depends on** KO-204, KO-009

**Screens**: static board `FinComposants` (proposal card), `FinIdeeProposition`, `FinCadrageProposer` (same dialog,
sprint 4).

**Why**: every app proposes the same way; a module should only write its instructions.

**To build**
- `defineProposal({ id, target, instructions, output })` in the Kit; generates the `module.propose` operation and
  wires it to the agent.
- Shared dialog: depth (L'essentiel / Complet), optional sources, run; proposal cards with Dismiss / Edit / Accept,
  "Accepter les N", Koklo's questions and what it left aside.

**Acceptance criteria**
- Given a new module declaring a proposal, then the dialog and cards work without module-specific screen code.

**Built**: `defineProposal` (`core/kit/src/proposal.ts`, the `ctx.agent` port, `<module>.propose` checked at startup), `ProposalDialog` in
`core/ui` (depth, sources, run, cards with Dismiss / Edit / Accept, "Accepter les N", questions, what Koklo left aside, the
reason `over-limit` and the notice `kit.agent.sourceKeyLeftOut` as messages), its texts in the web catalog
(`useProposalLabels`), the demo page `/dev/propose`. The platform's `ctx.agent` (organization key, model, budget) comes
with KO-206's route; `FinIdeeProposition` has no capture yet (pending in `docs/screens/index.json`).

---

### KO-209 · Put Koklo beside the open app

**Module** `core/shell` · **Size** M · **Status** Done · **Depends on** KO-206

**Screens**: `FinKokloACote`, `FinKokloACoteSombre`.

**Why**: the window's fourth, purple light promises "Koklo beside"; it has to keep that promise from the first app
(moved forward from sprint 5, Jo's decision of 2026-12-14).

**To build**
- The purple light of a window (and its keyboard equivalent) puts Koklo's panel beside that window: the window
  shrinks to leave the room, the panel is docked on the right at the window's height, its header reads
  "À côté de <app>".
- Koklo knows the app and the page open beside it and answers about them; bringing another window to the front
  moves Koklo beside it.
- Closing the panel, or pressing the light again, gives the window back its previous frame; in full screen, Koklo
  stays beside the window inside the full-screen space.
- Same conversation as the panel and the small window (KO-206, KO-207); light and dark.

**Acceptance criteria**
- Given the Idea window open, when pressing its purple light, then Koklo sits beside it, titled "À côté de Idée",
  and no part of the window is covered.
- Given Koklo beside a window, when closing Koklo, then the window gets back its exact previous frame.
- Given the screen comparison (KO-014), then `FinKokloACote` and `FinKokloACoteSombre` are compared.

**Out of scope**: Koklo beside the review of a deliverable (`FinKokloACoteRelecture`, sprint 5).

**Built**: `core/shell`. Koklo stands in one of four views, one at a time (`state/koklo-window.ts`,
`hooks/use-koklo-layout.ts`): the side panel, enlarged, a small window, or **beside**; the three first are a person's
mode, kept per person (`{ mode, corner }`, reading the `{ small, corner }` that KO-207 stored), the enlarged view is
never kept. This replaces the independent flags of KO-207 and is given to the `koklo` render prop as `panel.mode`
(`expanded` stays as `mode === "expanded"`). The purple light (and Ctrl+Shift+L, ⌘⇧L) puts Koklo beside the window in
front: the window is drawn from the screen's start margin to the panel, at the panel's height (`besideFrame`, the board's
geometry), while its own placement is not touched, so closing Koklo, or pressing the light again, gives back the exact
frame. Bringing another window to the front moves Koklo beside it. The panel's line reads "À côté de <app>" and the
context sent to the agent is the window beside it (as in KO-206). In full screen the window keeps the full-screen space
minus the panel's room.

**Decisions**:
- The window is docked while Koklo is beside it: no move or resize by hand (the board shows a fixed frame), and the left
  bar gives its room to the window, as on the board; in full screen the bar still comes out on the edge.
- Pressing the light again also closes Koklo and goes back to the side panel as the mode (the board's toggle does the
  same); closing with the cross or Escape keeps the mode, so the dock's Koklo opens beside the window in front again,
  as it does for the small window. This **deviates from the board's `closeKoklo`, which resets the split**; kept on
  purpose, as the mode is the person's remembered choice (as for the small window), to confirm with design.
- The chord is ⌘⇧L / Ctrl+Shift+L (not ⌘⌥J, the browser's developer tools, nor Ctrl+Alt, AltGr and VoiceOver's
  modifier); it is left to fields, open dialogs and search. The light stays pressed, and can turn beside off, where the
  screen is too small and Koklo falls back to the side panel. Docking or following another window is announced politely.
  A window cannot start a move or resize while Koklo is docked beside any window (it docks when it comes to the front),
  and a drag ends when its release is lost. A mouse click on the small window's grip does not cycle the corner.
- Where the screen leaves a window less than its minimum width beside the panel, Koklo stays a side panel rather than
  cover the window it is meant to leave whole.
- Global keys and a docked Koklo (small or beside): Escape closes it only while focus is inside Koklo, since in a window
  it belongs to the app; ⌘K opens search over it, Koklo waits under the search and comes back when it closes. The side
  panel and the enlarged view stay modal layers, as before (Escape from anywhere, search takes their place).
- KO-207 minors fixed in the same code: the small window's width follows its side inset on narrow screens; a drag starts
  after 4 px, and a drop on the same corner neither saves nor announces; the drag checks the pointer id and primary
  pointer and ends when the capture is lost; the bar has `user-select: none`; activating the grip (Enter, Space, a
  screen reader's click) goes to the next corner; the entrance animation plays once and a drop never replays it.

**Deviations from the board**: the board draws Koklo over the full-screen window; the ticket says "beside it inside the
full-screen space", so the window shrinks there too. `FinKokloACote` and `FinKokloACoteSombre` stay pending in the screen
bench (no capture in the repository, and Tickets is not built: the board's window is a ticket).
