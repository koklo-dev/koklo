# Sprint 13 · Data, Architecture and Technical

**Duration**: one week · **Version**: v0.3.0 · **Goal**: before the first ticket, the coding agent finds in Koklo the
data model, the architecture and the stack of the version, each proposed by Koklo in proportion to the project,
reviewed by the team in the Review app, frozen from the Framing folder, compared from one version to the next, and
explained in plain words to Marie, who signs the version as a whole. The three deliverables share one engine
(sections, groups, paginated items, sheet, YAML), which Security and Quality (sprint 15) reuse.

| Ticket  | Title                                                                                         | Size |
| ------- | --------------------------------------------------------------------------------------------- | ---- |
| KO-1301 | Store a deliverable's sections, groups and items in the spec (format 6)                       | L    |
| KO-1302 | Declare a deliverable once: generated operations, Framing, Review and Versions participations | L    |
| KO-1303 | Draw any deliverable: sections, groups, paginated items, sheet, YAML                          | M    |
| KO-1304 | Open the Data app: domains, tables, fields, diagram, sample sets                              | L    |
| KO-1305 | Let Koklo propose a deliverable, in proportion (Data first)                                   | M    |
| KO-1306 | Review, freeze and compare an engine deliverable (Data through the whole circuit)             | M    |
| KO-1307 | Show Marie a plain-language summary of a deliverable (Data first)                             | M    |
| KO-1308 | Open the Technical app: stack by role, requirements, environments                             | M    |
| KO-1309 | Define the API by zone and generate each operation's contract                                 | M    |
| KO-1310 | Open the Architecture app: schema, components by layer, decisions, flows                      | M    |
| KO-1311 | Give the coding agent the fields and operations of the deliverables                           | S    |
| KO-1312 | Finish the sprint: dark mode, phone, board comparison and the deliverables journey            | S    |

Order: KO-1301 to KO-1303 (the engine: format, operations, window), KO-1304 to KO-1307 (Data through the whole
circuit: app, Koklo, Review and Changes, Marie), KO-1308 and KO-1309 (Technical), KO-1310 (Architecture), KO-1311
(what the coding agent receives), KO-1312 last.

**Decisions taken for this sprint** (reversible, to confirm with Jo):

- **One engine, split along the module boundaries** (ADR 0004: a module imports only the Kit, the UI and the shell, so
  the engine cannot be a module the others import). `defineDeliverable` in `@koklo/kit` describes a deliverable's
  sections and generates its operations and its participations (`review`, `versionChanges`, and a new `framing`
  participation); `core/spec-format` holds the shared item envelope; `core/sync` a `deliverableCodec` factory;
  `@koklo/ui` the window pieces and Marie's summary page. Each module (`data`, `technical`, `architecture`) brings only
  its item schemas, its columns, its section kinds and Koklo's instructions.
- **Section kinds**: `list` (groups, then items) and `diagram` now; `summary` is the section Marie reads. `matrix` and
  `coverage` are reserved for sprint 15 (Security's rights, Quality's coverage) and refused until then.
- **English keys at the historical paths**: `data/tables/<id>.yaml`, `api/endpoints/<zone>.<verb>.yaml`,
  `tech/stack/<id>.yaml`, `nfr/NFR-nnn.yaml`, `architecture/components/<id>.yaml`, `architecture/adr/ADR-nnn.md`,
  `architecture/flows/<id>.yaml`. A legacy French file that the old schemas of `core/spec-format` read is rewritten
  in English at the next commit, as the Design did for `S-01.json`; a legacy file that does not parse is left alone.
- **Marie validates nothing in these three deliverables**: her signature of the version covers them ("Pour
  information : vous n'avez rien à valider ici. Votre signature de la version couvre l'ensemble."). They declare no
  `validation` participation, and the signature stays conditioned on the Functional spec (and the Design).
- **Koklo's proposal runs in the operation's `prepare`** (the Design's pattern, `askKoklo` with `size: "document"`),
  not on a worker queue. "L'essentiel" by default, "Complet" on request; what goes beyond is listed as left out. Free
  framing: any order, a deliverable can be set aside, Koklo suggests and never locks.
- **Items are plannable** (`planned_for`) like features; a deliverable's groups are one ordered file
  (`<root>/groups.yaml`, keyed by section) and are not reviewed one by one.
- **Freezing an engine deliverable** needs at least one item and nothing left to review, and is refused while Koklo
  writes it.
- **The YAML view shows the exact file** the commit writes (the codec's output), read through `ctx.spec.file`.
- **Diagrams stay sober**: neutral boxes, hierarchy by the violet accent in the text, never a colour per domain.
- **Architecture has no board** (it was set aside in the demo). It is built on the engine (Schéma, Composants,
  Décisions, Flux) and checked by hand against the engine's pages; its boards are follow-up KO-1252.
- The three modules stay previewed (`KOKLO_PREVIEW_MODULES`, each `requires: ["framing"]`), so `develop` stays
  releasable.

**The sprint's decisions, as built** (KO-1312, the list above with what the tickets changed; each ticket's **Built**
holds the details):

- **One engine, split as planned**: item formats in `core/spec-format` (`DELIVERABLE_ITEM_FORMATS`, `spec_version: 6`),
  one codec per format in `core/sync`, `defineDeliverable` in the Kit (operations, permissions, the `review`,
  `versionChanges` and `framing` participations, then `proposal` and `summary`), the window in `@koklo/ui` and
  `@koklo/shell`. The three modules bring their kinds, sections, sheets, checks and Koklo's instructions
  ([deliverable format](../guides/deliverable-format.md)).
- **Koklo proposes in `prepare`**, one retry on the engine's checks, `L’essentiel` by default (at most 8 items a
  section unless the module says fewer or more: Technical 10 choices, 12 operations), what goes beyond left out with its
  reason; one run table per module from one Kit helper. The items are written in one transaction, so the progress jumps
  from 0 to N (KO-1262).
- **The Review reads the engine as the Functional spec** (groups accepted whole, a proposal's sheet, `Modifier dans
  Données` opens the module); an item frozen or signed changes only for a later version (`forVersion`), which the
  windows do not offer yet (KO-1256, KO-1270, KO-1275).
- **Freeze and reopen from the deliverable's window**, through the Framing; Koklo writes the client's summary right after
  a freeze there (not over MCP yet, KO-1266); the summary is one file per deliverable (KO-1267).
- **Marie validates nothing** in these deliverables: no `validation` participation; her roles hold `<module>.clientRead`
  only; she reads the summaries under one `Comment l’agence le construit` (KO-1265) once a version holding them frozen
  is handed to her.
- **Secrets named, never shown**, refused by the host anywhere in the spec (`kit.error.secretValue`); an API operation's
  contract is generated from its sheet and the Data's fields, never written.
- **Items in key order** (KO-1259), English keys at the historical paths, legacy French files rewritten as read.
- **Boards**: the twelve boards compared, rules and decisions drifted with dated reasons; Architecture has no board
  (KO-1252), audited in the dark and on a phone. The journey runs seventh in `test:journey`.

**Data**:

- Spec, `spec_version: 6` (format 5 plus the kinds below; nothing moves but the legacy files rewritten as read):
  - `data.group` (`data/groups.yaml`), `data.table` (`data/tables/<id>.yaml`: id, group, title, role, fields with
    name, type, required, note, reference and personal, relations with target and cardinality), `data.sample`
    (`data/samples/<id>.yaml`).
  - `technical.group` (`tech/groups.yaml`), `technical.choice` (`tech/stack/<id>.yaml`), `technical.operation`
    (`api/endpoints/<zone>.<verb>.yaml`: call, who, input and output fields referencing Data fields),
    `technical.requirement` (`nfr/NFR-nnn.yaml`), `technical.environment` (`tech/environments/<id>.yaml`: address,
    deployment, data set, secret names only).
  - `architecture.group` (`architecture/groups.yaml`), `architecture.component`, `architecture.adr`,
    `architecture.flow`.
  - `<root>/summary.yaml` per deliverable (lead, points with title and text, written by, at).
  - Every item carries the Functional spec's review envelope (`proposed_by`, `to_review`, `reviewed`, `proposed_why`,
    `added_in`, `planned_for`).
- Tables: no table for the items (everything is in the spec); one run table per module (`data_runs`,
  `technical_runs`, `architecture_runs`: who asked, depth, state `writing` | `done` | `failed`, counts, left out),
  made with one Kit helper so the three stay identical.

---

### KO-1301 · Store a deliverable's sections, groups and items in the spec (format 6)

**Module** `core/spec-format`, `core/sync`, `core/platform` · **Size** L · **Status** In review · **Depends on** KO-802

**Screens**: none (the format).

**Why**: three deliverables, then two more in sprint 15, store groups and items the same way; the codecs and the
format moves are hard-coded for the Functional spec, the Design and the Mockups.

**To build**

- `core/spec-format/src/deliverable.ts`: the groups file schema and the item envelope (the review fields, as
  `FunctionalFeatureSchema` has them), and `defineItemFormat({ kind, path, schema })` with a pure YAML emit and parse.
- `core/sync/src/codecs.ts`: the flags `functionalSpec`, `designSpec`, `mockupSpec` become `module` (synced only while
  that module is on) and `format` (the first commit holding one moves the manifest to that format);
  `functionalKinds()`, `designKinds()`, `mockupKinds()` become `kindsOf(module)` and `formatMoves()`; a
  `deliverableCodec` factory.
- `core/sync/src/sync.ts`: `heldKinds` and `heldOff` take the set of modules on (and `apps/worker/src/run-sync.ts`
  passes it); `upgradeToFormat4` and `upgradeToFormat5` become one loop over the format moves, adding 5 → 6.
- `PLANNABLE_KINDS` (`core/platform/src/versions.ts`) takes the kinds a module declares plannable.
- `ctx.spec.file(kind, key)` (path and exact content) in the Kit's spec port.
- Legacy readers: the French `TableV2` and `OperationSchema` files read into the new kinds.

**Acceptance criteria**

- Given a format 5 repository, when the first `data.table` is committed, then `koklo.project.yaml` says
  `spec_version: 6` and nothing else moves.
- Given `data` not previewed, then `data/` is neither read nor written.
- Given a legacy `data/tables/rendez-vous.yaml` with French keys, then it is read and rewritten in English at the next
  commit.

**Operations**: none.

**Data**: the format above.

**Out of scope**: the operations (KO-1302).

**Built** (decisions to confirm with Jo):

- **The engine's format.** `core/spec-format/src/deliverable.ts`: `defineItemFormat({ kind, path, schema, key?,
  single?, plannable?, markdown?, legacy? })` gives a kind's pure `emit`, `parse`, `validate`, `pathOf`, `keyOfPath`
  and `owns`. The path is a template (`data/tables/{key}.yaml`); a path without `{key}` holds the one element of its
  kind (`single`). Keys are written in snake_case, in the schema's order whatever the data's order; `added_in` is
  written `v0.1.0`; a `planned_for` line is read past (the sync adds it). A file whose name is not its key is refused.
  `ITEM_GROUP` (the optional `group`) and `ITEM_ENVELOPE` (`proposed_by`, `to_review`, `reviewed`, `proposed_why`,
  `added_in`, as `FunctionalFeatureSchema`) are spread into every item schema; `groupsFormat` (`<root>/groups.yaml`, a
  map of section id to its ordered groups, a group once per section) and `summaryFormat` (`<root>/summary.yaml`: lead,
  1 to 6 points, `written_by`, `at`).
- **The kinds of the "Data" section.** `core/spec-format/src/deliverables.ts`, at the historical paths: `data.group`,
  `data.table` (fields: name, type from a closed list, `primary`, required, note, reference, personal, enum
  `values`, text `max`; relations with target and cardinality `1-1`, `1-0..1`, `1-n`, `n-1`, `n-n`; `sources`),
  `data.sample`, `data.summary`; `technical.group`, `technical.choice` (`chosen` or `open`), `technical.operation`
  (call, who, `read` / `write` / `internal`, input and output fields with an optional Data field `<table>.<field>`,
  errors, features, rules), `technical.requirement`, `technical.environment` (secret names only), `technical.summary`;
  `architecture.group`, `architecture.component` (links, asynchronous or not), `architecture.adr` (a Markdown file:
  front matter, then `## Context`, `## Decision`, `## Consequences`), `architecture.flow`, `architecture.summary`.
  Item ids are lower case with `-` or `_` (`rendez_vous`, `rendez-vous`); operations keep `<zone>.<verb>`,
  requirements `NFR-nnn`, decisions `ADR-nnn`. Groups files and summaries are not plannable, every item is. The
  modules (KO-1304+) may still adjust these schemas: they are not used by any screen yet.
- **Legacy readers.** A French table (`TableV2Schema`) is read into `data.table` (`nom` → title, `description` →
  role, the zone's slug → group, `texte(n)` → text of max n, `ref(T-x)` → uuid referencing `x`, "Obligatoire" →
  required, the other constraints → note); `resume_client` and a field's `regle` are dropped. A French operation
  (`OperationSchema`) is read into `technical.operation`. Both stay at their path (`rendez-vous.yaml` keeps the key
  `rendez-vous`) and are rewritten in English by the next commit: the codec's parse says `legacy`, and
  `migrateIncoming` queues the rewrite as for `S-01.json`. A file that parses in neither format is left alone. The
  other legacy files are follow-up KO-1254.
- **Codecs.** `functionalSpec`, `designSpec` and `mockupSpec` became `module` (`functional`, `design`; the mockups'
  kinds stay under `design`, as before) and `format` (Design 4, mockups 5, deliverables 6). `CodecRegistry` has
  `kindsOf(module)`, `modules()`, `plannableKinds()` and `formatMoves()`; `deliverableCodec(format, { module? })`
  makes a codec of an item format (module: the kind's prefix unless said), and `defaultCodecs()` holds the three
  deliverables' codecs (`deliverableCodecs()`).
- **Sync.** `SyncDeps.modules` lists the modules on (`functional` and `design` stay as shorthands); `heldKinds` and
  `heldOff` hold every kind of a module that is off, reading and writing. The worker passes the installed modules that
  are enabled (`isModuleEnabled`), so `data/` is neither read nor written until `modules/data` is installed and
  previewed. `upgradeToFormat4` and `upgradeToFormat5` became `upgradeFormats`, one loop over `formatMoves()`: the move
  to N comes with the first commit holding a change of a kind of format N or above (among the modules on) and applies
  to a manifest at N − 1. So a first table takes a format 5 repository to 6, and a format 3 one to 6 through 4 and 5,
  as a mockup already took 3 to 5; the Functional spec, the Design and the Mockups move exactly as before.
- **Plannable kinds.** `DELIVERABLE_PLANNABLE_KINDS` (`core/platform/src/versions.ts`, by module) joins
  `PLANNABLE_KINDS`; the sync's tests check it equals the codecs' `plannableKinds()` and the kinds of the database's
  default plan (migration `0034_plannable-deliverable-items`, which adds them to the trigger). A module that declares a
  new plannable kind adds it in all three places.
- **`ctx.spec.file(kind, key)`** (`KitSpecFile`: path and content), served by `readSpecFile` in `core/sync`: the codec's
  output with `planned_for` when the project has versions, at the path the commit writes. A test checks it is byte for
  byte the committed file. Null for a missing element or an unknown kind.
- Found and left: turning a module on does not import its files until the next push (the sync reads git only when the
  head moved), follow-up KO-1253.

---

### KO-1302 · Declare a deliverable once: generated operations, Framing, Review and Versions participations

**Module** `core/kit`, `apps/api`, `modules/framing`, `modules/review` · **Size** L · **Status** In review · **Depends on**
KO-1301

**Screens**: `FinCadrageDossier*` (the tiles' state), `FinVersionsPrete` ("Contenu de v0.1.0").

**Why**: each deliverable must be readable and writable on the three doors, counted by the Framing folder, frozen,
reviewed and compared, without copying the Functional module; Framing and Versions only know the Functional spec and
the Design today.

**To build**

- `defineDeliverable({ module, deliverable, sections, items })` returns the operations (three doors, permissions
  `<module>.read` and `<module>.write`): `overview` (sections and counts), `groups`, `items` (8 per page, search),
  `item` (sheet rows, table, YAML), `createItem`, `updateItem`, `moveItem`, `deleteItem`, `createGroup`,
  `updateGroup`, `deleteGroup`, the review operations (`reviewSummary`, `reviewGroups`, `acceptGroup`,
  `reviewProposal`, `acceptProposed`, `dismissProposed`) and `diff`; plus its `review`, `versionChanges` and `framing`
  participations.
- The `framing` participation (counts, to review, started, writing): `apps/api/src/operations/framing.ts` asks it for
  the folder's states, freezing and setting aside, instead of `deliverableKinds`, `functionalContent` and the
  "nothing to freeze" branch; the Functional spec and the Design keep their own rules as participants.
- `apps/api/src/operations/versions.ts`: the version page's contents and the elements list come from the
  participations; `lockSpec` moves to the Kit (`ctx.spec.lock`), so API code no longer imports `@koklo/functional`.
- `reviewProposalOutput` takes an optional sheet (rows and table); criteria become optional.

**Acceptance criteria**

- Given Data with 6 tables, then the Framing folder says "en cours" and "Contenu de v0.1.0" says "6 tables · 31
  champs".
- Given 2 tables to review, then freezing Data is refused with the count.
- Given the parity test, then every generated operation is on the MCP door and the agent's door.

**Operations**: the generated ones above, for `data`, `technical` and `architecture`.

**Out of scope**: the window (KO-1303), Koklo's proposal (KO-1305).

**Built** (decisions to confirm with Jo):

- **`defineDeliverable({ module, deliverable, sections, items })`** (`core/kit/src/deliverable.ts`) returns
  `permissions` (`<module>.read`, `<module>.write`), `entities` (`<module>.group` and the item kinds), the 19
  operations and the `review`, `versionChanges` and `framing` participations; a module spreads them into
  `defineModule`. A section is `list` (groups then items, or `flat`), `diagram` or `summary`; `matrix` and `coverage`
  throw until sprint 15. An item kind gives its `unit`, an optional zod `input` (checked field by field before the
  codec), its `titleField` / `summaryField`, `sheet` rows and `table` (labels are message keys of the module),
  `measures` (`{ unit: "field", count }`) and an optional `keyOf`; the default key is the `id` given, else the title in
  snake_case made unique. `writing(ctx)` says when Koklo writes it (KO-1305 plugs its run table there).
- **Generated operations**: `overview`, `groups`, `items` (8 a page, `query`, `group` or `none`), `item` (row, data,
  sheet, and the exact file through `ctx.spec.file`), `createItem`, `updateItem` (the fields given replace theirs, the
  review envelope is kept), `moveItem` (group and/or version), `deleteItem`, `createGroup`, `updateGroup` (title,
  description, position), `deleteGroup` (refused while it holds an item), the Review's six, `diff` and
  `framingState`. Every write takes `ctx.spec.lock()`, logs with `kit.deliverable.log.*` (a `select` on the
  deliverable in the Kit's catalog) and is refused in a signed version, or where the deliverable is frozen or set
  aside (`kit.deliverable.error.*`). A list given a `version` holds the items planned for exactly it; without one,
  every item.
- **The Review**: a proposal's id is `<section>.<key>` (`tables.rendez_vous`; `ProposalId` now takes up to 160
  characters), a Review group `<section>/<group>`, or the section for a flat one (titled with `ctx.t(section.title)`).
  "Modifier" writes the `titleField` / `summaryField`; criteria are ignored. `proposedAt` is null (the spec keeps no
  time per element). `reviewProposalOutput` has an optional `sheet` (rows and table); `criteria` and `nextCriterion`
  became optional, and the Review's page and form show criteria only when given.
- **The diff**: a version holds the items planned up to its number (a signed one reads its snapshot); each item's
  lines are its sheet rows then its table rows (`what.unit: "line"`, a new field word `content`, the Versions page
  says "n lignes"). Evolutions of an item (a change planned for a later version) do not exist yet: follow-up KO-1256.
- **The `framing` participation** (`core/kit/src/framing.ts`, `defineFramingState`, checked at startup like the
  others, two modules cannot frame one deliverable): `{ version, started, items, toReview, writing, measures }`, plus
  `items` (kind and page of each plannable kind) and `app` for the Versions page. `framing.ts` asks the participants
  through `ctx.call` for the folder (in progress, `measures` on each line), the freeze (refused while Koklo writes,
  with the count to review, or with nothing planned: `framing.error.nothingInDeliverable`) and setting aside (refused
  while not empty: `framing.error.deliverableNotEmpty`). The Functional spec and the Design keep their own rules;
  Security and Quality still answer `framing.error.noContent`. `framingOf` now suggests the first deliverable still to
  do among those an app writes (the Functional spec, then the participants, in the folder's order): with Data on and
  the Functional spec started, Koklo suggests Data.
- **Units**: `DELIVERABLE_UNITS` in the Kit (item, group, table, field, sample, choice, operation, requirement,
  environment, component, decision, flow), with their words in the Versions catalog: "Contenu de v0.1.0" says
  "Données · 6 tables · 31 champs" from `contents[].measures` (new; `counts` stays the Functional spec's).
- **Versions**: `versions.get` takes each line's `measures` from `framing.overview`; `versions.elements` lists the
  participants' plannable items too (by `framing.items`), each with its deliverable, its frozen state and its page,
  ordered by deliverable then number. What the client receives and her progress stay the Functional spec's (Marie
  validates nothing in these deliverables: no `validation` participation).
- **`ctx.spec.lock(busy?)`** (`kit.error.specBusy` by default) replaces `lockSpec` of `@koklo/functional` in
  `versions.ts` and `framing.ts`; it is the same lock (`functional-spec:<project>`, `specLockName`), so git imports and
  conflicts still cross it; `waitForLock` is the Kit helper behind it, which the Functional module's `lockSpec` now
  uses. The worker's run context gives it too.
- **Tests**: `core/kit/test/deliverable.test.ts` (a `ledger` test deliverable: generated ids and permissions, startup
  checks, groups and pagination, writes refused when frozen, signed or set aside, 6 tables · 31 fields, the Review, the
  diff), the parity test with a generated module, and `apps/api/test/deliverable.integration.test.ts` (a test `data`
  module over Postgres: the folder says in progress, "6 tables · 31 champs" on the Versions page, freezing refused
  with 2 to review, the Review's counts, frozen items locked, the MCP door).
- Left for the modules: the product space's `defaultModules` should list `data`, `technical` and `architecture`
  (KO-1304 and after), or no role holds their permissions in an existing space; the versions list (`versions.list`)
  still counts features only (follow-up KO-1255).

---

### KO-1303 · Draw any deliverable: sections, groups, paginated items, sheet, YAML

**Module** `core/ui` · **Size** M · **Status** In review · **Depends on** KO-1302

**Screens**: `FinDonneesTables`, `FinDonneesGroupe`, `FinDonneesTable`, `FinDonneesYaml`, `FinTechniqueEnv`.

**Why**: Jo's rule for every deliverable: a sidebar with sub-entries, a short paginated list, then a detail page;
never a page that stacks everything.

**To build**

- `core/ui/src/deliverable/`: the deliverable's window (one window, one block): the sidebar lists the sections with
  their counts and shows a section's groups only under the active section; breadcrumb app › section › group › item;
  the frozen line ("Figé le 6 févr. · dans v0.1.0"), "Relire" and "Proposer avec Koklo" places.
- The groups list (name, description, count, "1–4 sur 4"), the items table (columns from the section, mono, name and
  secondary cells with ellipsis, 8 per page, search "Rechercher dans Données", no result), a flat section going
  straight to its items.
- The item page: sheet rows, the field table (a `→ table` reference in the accent), the "Fiche" / "YAML" segment, the
  code block "YAML · ce qui est dans le dépôt", back to the group.
- A registry of section kinds so a module renders its own (`diagram`, `summary`; later `matrix`, `coverage`), and
  helpers so a module's screen stays short.

**Acceptance criteria**

- Given 9 items in a group, then page 2 shows one item and the pager says so.
- Given "YAML" on `rendez_vous`, then the exact committed file shows.
- Given a narrow window, then the sidebar gives way to a section picker.

**States to cover**: loading, error, empty deliverable, insufficient permissions, dark, narrow window.

**Out of scope**: each module's content (KO-1304 and after).

**Built** (decisions to confirm with Jo):

- **Split along the boundaries.** The pieces that draw (no text of their own, labels as props, as every `@koklo/ui`
  component) are in `core/ui/src/deliverable/`: `DeliverableHeader` (back, title 28 px, an item's key in mono, the line
  under it, then the state, the actions and the search), `DeliverableStatus` (green `verified` chip "Figé le 6 févr. ·
  dans v0.1.0", amber when set aside; no padlock), `DeliverableGroups` (Groupe, Contenu, Éléments; "1–4 sur 4" alone
  on one page, the pager beyond 10), `DeliverableItems` (the section's columns, `name` / `mono` / `text` cells on one
  line with an ellipsis, a chevron, the pager always), `DeliverableSheet` (rows as label and value, the table with its
  key in mono and a `→ table` cell in the blue accent), `DeliverableCode` (the boards' dark block, "YAML · ce qui est
  dans le dépôt"), `DeliverableViewSwitch` (Fiche / YAML on `.ko-segmented--bar`) and `DeliverableSectionPicker`;
  styles in `styles/deliverable.css`. The window is in `@koklo/shell` (`src/deliverable/`), where the window's sidebar,
  trail and host live: `DeliverableWindow`, with its words in the shell's catalog (`shell.deliverable.*`, fr and en).
- **A module's screen** gives a `defineDeliverableView({ module, deliverable, title, sections })` (per section: icon,
  title, lead, columns, the title of an item's table; every text a message key of the module), its words
  (`useDeliverableTranslate(messages)`) and its kinds, so the Data screen is a few lines:
  `<DeliverableWindow {...props} view={dataView} t={t} kinds={{ diagram: DataDiagram }} />`. Its app declares
  `routes: deliverableRoutes(screen)` (new in the Kit: `/`, `/$section`, `/$section/$group`, `/$section/$group/$item`,
  `-` for the items in no group, as a flat section's) with `dynamicSidebar: true` and no static sidebar.
- **The registry of kinds** is the `kinds` prop: `diagram`, `summary`, and later `matrix` and `coverage` map to a
  module's component (`DeliverableKindProps`: the section, the overview, `t`, `call(operation)` on the module's own
  operations, `openItem`, `openSection`); the window draws `list` itself, and a kind nobody draws says "Cette section ne
  s'affiche pas encore ici." instead of breaking.
- **The window** (one window, one block): the sections, with their icons, in the window's sidebar (the items' count on a
  grouped list, as the boards), the groups of the open section under it only, the section current only while no group
  is open; the trail app › section › group › item key; a flat section goes straight to its items, a grouped one shows
  the items in no group as a last "Sans groupe" row. The page's address keeps the group's `page`, the search (`q`,
  `found`) and `view=yaml`; back from an item returns to the group at the page left. The search covers the open
  section ("Rechercher dans Données"), results with a Group column, "Rien ne correspond." with "Demander à Koklo" and
  "Effacer la recherche"; the field keeps the focus while the page under it changes. "Relire n propositions" opens the
  Review at `/deliverable/<deliverable>` when there are proposals and the Review is installed; "Proposer avec Koklo"
  shows where the module gives `onPropose` and the person may write (KO-1305 plugs it).
- **States**: loading (the skeleton, "Chargement de Données"), a failure with "Réessayer" that reads again, an empty
  deliverable ("Données est encore vide", Koklo's proposal for whoever may write, a plain sentence otherwise), no
  `<module>.read` (nothing asked of the server) or a `kit.error.forbidden` ("Vous n'avez pas accès à Données"), an item
  gone, a file not yet in the repository, dark (tokens only; the code block is dark in both modes), and a narrow
  window: the shell already hides the entries a screen gives its sidebar below 620 px, so the page shows the section
  picker there (container query).
- **Kit**: an item kind may give `cells(data)`, the other cells of its row (`8 champs`, `clientes, creneaux`), and
  `<module>.items` returns them on each row; `<module>.overview` says whether a section is `flat`; the outputs of
  `overview`, `groups`, `items` and `item` are exported as types (`DeliverableOverview`, `DeliverableGroups`,
  `DeliverableItemsPage`, `DeliverableItemPage`).
- **Which items a list holds**: the version the desktop follows, else the overview's (as the sidebar's counts), every
  item in a project without versions. Items planned for later are not listed yet: follow-up KO-1257.
- **Tests**: `core/ui/src/deliverable/deliverable.test.tsx` (each piece, axe on the sheet, the picker shown only in a
  narrow window), `core/shell/src/deliverable/deliverable-window.test.tsx` (sidebar and groups under the open section
  only, page 2 of a group of 9 shows one item and "9–9 sur 9", the exact YAML of `rendez_vous`, a flat section, the
  search, a kind, the picker, loading, failure and retry, empty, forbidden, the address), the Kit's `cells` and
  `deliverableRoutes`, and a "Livrable" block on `/dev/ui` (checked by its axe test, light and dark). The shell has no
  `axe-core`: follow-up KO-1258.

---

### KO-1304 · Open the Data app: domains, tables, fields, diagram, sample sets

**Module** `data` (new) · **Size** L · **Status** In review · **Depends on** KO-1303

**Screens**: `FinDonnees`, `FinDonneesTables`, `FinDonneesGroupe`, `FinDonneesTable`, `FinDonneesYaml`.

**Why**: what the site records, readable by the team and by the coding agent, in domains, with the relations.

**To build**

- `modules/data` (Kit module, previewed, `requires: ["framing"]`, the Kit's Data look), catalogs (fr, en), opened from
  the Framing folder's Data tile; sub-title "Ce que le site enregistre".
- Sections: Diagramme (the domains as sober boxes with their tables, the relations and their cardinality, "6 tables en
  4 domaines. Un clic sur une table ouvre sa fiche."), Tables (groups = domains; columns Table, Rôle, Champs, Liée à),
  Jeux d'exemple (flat; Jeu, Contenu, Sert à).
- Editing a table by hand: fields (name, type from a closed list, required, note, reference, personal), relations;
  a reference must name an existing table (pure check, from the old `rule4-data.ts`).
- `data.fieldsFor` (read): the tables and fields for a list of names, for the Design's brief (KO-1311).

**Acceptance criteria**

- Given the salon's tables, then the diagram shows the 4 domains and opening `creneaux` opens its sheet.
- Given a field `→ clientes` whose table is removed, then the save is refused with the field's name.
- Given a client, then the team's operations are refused.

**Operations**: the generated `data.*`, `data.diagram`, `data.fieldsFor` (`data.read`).

**Out of scope**: Koklo's proposal (KO-1305), the Review (KO-1306).

**Built** (decisions to confirm with Jo):

- **A thin module on the engine.** `modules/data` declares `defineDeliverable` with three sections: `diagram` (Diagramme,
  drawing `data.table`), `tables` (a grouped list: groups are the domains of `data/groups.yaml`) and `samples` (flat).
  The manifest spreads the engine's 19 operations and its `review`, `versionChanges` and `framing` participations, adds
  `data.diagram` and `data.fieldsFor` (reads, `data.read`), `requires: ["framing"]`, the product space only, the Kit's
  Data look (rust, `database`), no desktop tile. The app's routes are `deliverableRoutes`; one screen renders the
  engine's `DeliverableWindow` with the module's view and its `diagram` kind.
- **Previewed.** `data` joins `PREVIEW_MODULE_IDS` (`data` without `framing` stops the process), `dev.env`, the
  staging manifest, the README and `docs/guides/preview-modules.md`, and is registered in the API and the worker like
  `mockups`. The e2e configs are unchanged: no journey covers Data yet (KO-1312).
- **Permissions.** `data` is in the product template's `defaultModules`, and migration `0035_data-in-product-spaces`
  adds it to the product spaces already made (as `0031` did for the Design), so their roles hold `data.read` and
  `data.write`. The client's space does not get it: every `data.*` operation answers 403 to Marie.
- **Framing.** The folder's tiles open the module named after the deliverable when the instance has it, else the
  framing's own page (Design, Versions, and now Data; later Technical, Architecture) instead of one branch per app.
- **Editing a table by hand** (`Nouvelle table` on the Tables pages, `Modifier` on a table's page, for a person who may
  write): name, domain, role; each field's name, type from the closed list, the table it cites (which makes it a
  `uuid`), required, personal and note; relations with target and cardinality. Primary keys, enum values and text
  lengths are kept as they are (no control yet). The page is the module's (`?edit=1` / `?new=1` on the window's
  address), with the window's trail and the sections in its sidebar.
- **The reference check.** A new Kit hook, `check(data, { key, keysOf })` on an item kind, runs in `createItem` and
  `updateItem` before the write. Data refuses a field whose `reference` names no existing table
  (`data.error.unknownReference`, with the field and the table), a relation to a missing table and a sample set naming
  one; a table may cite itself. Deleting a table is not refused: the tables citing it are refused at their next save
  (the acceptance criterion).
- **The diagram**: the domains in their order as neutral boxes (title, `n tables`, each table a mono button that opens
  its sheet), a `Sans domaine` box for tables in none, then `Liens entre les tables`: each declared relation, then each
  reference no relation declares (drawn `n → 1`), `facultatif` when every field holding it is optional. No violet: the
  board has none, the rule allows it only in text. The lead `6 tables en 4 domaines.` comes from the overview: a diagram
  section now counts what the list of its item holds.
- **Sheets.** A table's sheet says Domaine (the Kit now gives `sheet` the group's title), Rôle and Liée à, then its
  fields (Champ, Type, Obligatoire, Note; `Clé` for the identifier, `→ table` for a reference). The list's columns are
  Table, Rôle, Champs (`8 champs`, counted by a new `count` column option) and Liée à. Types and yes/no travel as the
  module's message keys (`data.type.timestamp`), which the window now translates in cells and sheet values; the board's
  `Réservations` under Champs on FinDonneesGroupe is taken as a board slip.
- **Order.** Tables are listed and drawn in key order (`creneaux` before `rendez_vous`): the spec stores no order for
  items, where the boards keep the order they were written (follow-up KO-1259).
- **`data.fieldsFor`**: a name is a table (id or title, accents and spaces ignored) with all its fields, `table.field`,
  or a field name in every table holding it; each field with its type, required, note, reference and personal;
  unknown names listed.
- **Seed**: `data-salon` (being framed, to edit) and `data-fige` (boards FinDonnees*: frozen for v0.1.0 on 6 Feb.,
  v0.1.0 being built), from `src/demo/salon.ts`: 6 tables, 31 fields, 4 domains, 3 sample sets (the samples keep the
  board's short texts: `Contenu` and `Sert à` of the list).
- **Tests**: the module's domain, operations (in-memory spec), catalogs, manifest, diagram and editor tests;
  `apps/api/test/data.integration.test.ts` (the 4 domains and `creneaux`'s sheet, a save refused with `cliente_id`
  once `clientes` is removed, the client refused, the closed lists equal to the format's); the KO-1302 integration test
  now runs on the real module; the seed's `data-fige`; the Kit's `check` and diagram counts; the shell's counts,
  translated cells and edit places; the Framing folder's Data tile.
- Found and left: item order (KO-1259); the Review and the Versions diff show the module's keys raw in a sheet's cells
  (KO-1260, with KO-1306); domains and sample sets have no screen to edit them (their operations are on the three
  doors), and removing a table cited by others says nothing (KO-1261).

---

### KO-1305 · Let Koklo propose a deliverable, in proportion (Data first)

**Module** `core/kit`, `data` · **Size** M · **Status** In review · **Depends on** KO-1304

**Screens**: `FinDonnees` (the empty app's "Proposer avec Koklo"), `FinKokloACoteRelecture`.

**Why**: an empty app is never a blank page; Koklo proposes what the project needs, no more ("L'essentiel").

**To build**

- A Kit helper for a deliverable's proposal: `<module>.propose`, an action that asks Koklo in `prepare`
  (`size: "document"`, as `design.proposeScreens`); depth "L'essentiel" by default, "Complet" on request; items
  written to review with their reason; what goes beyond is listed as left out; one retry on the engine's checks.
- Data reads the Functional spec (frozen, else current), the idea and the Design's "Données affichées".
- The run table (`data_runs`, from one Kit helper) and the button's progress ("Koklo propose…", then "Relire N
  propositions").
- Errors in Koklo's words (no key, refused, too long): the deliverable stays as it was. The simulated model
  (`KOKLO_LLM=fake`) proposes the salon's 6 tables.

**Acceptance criteria**

- Given a Functional spec of 6 groups, then "L'essentiel" proposes at most 8 tables, all to review.
- Given no AI key, then the button says why and links to the Settings.

**Operations**: `data.propose` (`data.write`, asks Koklo).

**Built** (decisions to confirm with Jo):

- **One Kit helper, declared with the deliverable.** `defineDeliverable` takes an optional `proposal` (`runs`,
  `instructions`, `sources(ctx, projectId)`, `kinds` with the JSON schema of each item kind and an optional `read`,
  `limits` by section) and then generates `<module>.propose` and `<module>.proposal`
  (`core/kit/src/deliverable-proposal.ts`). `propose` is an `asksKoklo` write: its `prepare` refuses while a run is
  writing or where the version is signed or the deliverable frozen or set aside, records the run, asks Koklo once with
  `size: "document"` (the Kit's frame, then the module's instructions, all in English; the sources as data: the
  limits, what the module reads, the items already there), then applies the proportion and the engine's checks (each
  item's `input`, then its `check` against the items that exist and those proposed with it); when some fail, Koklo is
  asked once more with its answer and the failed checks, and what still fails is left out (and what cited it with it).
  `run` writes the new groups, then each item to review (`proposed_by: koklo`, `to_review`, `proposed_why`, `added_in`,
  planned for the version the desktop follows, else the current one) and closes the run. Koklo's door and a local
  agent pass their own `proposal` (groups and items) and ask no model; `proposalIssues` accepts a deliverable's
  `propose` (marked by the Kit), the parity test passes. Items already in the deliverable stay: Koklo is told them and
  a key already used is left out (`Déjà dans le livrable`).
- **Proportion.** "L'essentiel" by default: at most 8 items a section unless the module says fewer ("Complet": 40).
  Data sets `tables` 8 / 30 and `samples` 3 / 6; its instructions ask for 4 to 8 tables in 2 to 5 domains and no
  sample set for "L'essentiel". What goes beyond the limit, what Koklo itself kept aside, what fails the checks and
  what exists already are the run's `leftOut`, each with its reason in the person's language.
- **One run table helper.** `defineDeliverableRuns(module)` makes `<module>_runs` (who asked, depth, instruction, state
  `writing` / `done` / `failed`, total, written, left out, error key, ended at; checks on state and depth), with
  `latestDeliverableRun`, `deliverableRunWriting` and `deliverableRunsPrivacy`, so `technical_runs` and
  `architecture_runs` will be the same table. The engine's `writing` (freezing waits, KO-1302) reads it by default. The
  run is written outside the write's transaction (in `prepare`, and on a failure of `run` through the prepare's
  connection), so the button sees Koklo at work and a failure never leaves it waiting; a run still `writing` after 10
  minutes (its process died) is read as failed (`Koklo s'est arrêté en route`).
- **Data** (`modules/data`): `data_runs` and its migration `0000_data-runs`, its privacy (the runs a person asked for
  are exported with her, erased without her name), `src/agent/instructions.ts` and `src/proposal.ts`: through
  `ctx.call`, the Functional spec of the current version (`functional.list`, said frozen when every feature is), the
  idea (`idea.get`) and, when the Design module is on, each kept screen's "Données affichées" (`design.screenList`,
  then `design.brief`, 30 screens at most); each read that fails is left out. The JSON schema of a table is strict
  (fields with the closed list of types, references, relations, features `F-nnn`); an empty note or reference is left
  out before the checks.
- **The simulated model** (`KOKLO_LLM=fake`, `core/llm/src/testing/data-answers.ts`, recognised by the instructions'
  first words) answers the salon's 6 tables (31 fields) in 4 domains, each with why, and "Historique des
  modifications" left out; "Complet" adds the 3 sample sets.
- **The window** (`@koklo/shell`, for every engine deliverable): the empty app welcomes the person on every section,
  its diagram too (`Proposer avec Koklo` / `Écrire à la main`, which opens the first section that adds by hand). The
  choice dialog is centred over the app: `L'essentiel` (first, `Recommandé`), `Complet`, `Écrire à la main`, then an
  optional `Consigne`; the module gives its own words (`view.propose`: Data says what Koklo reads and what each depth
  gives). One Koklo button at the top of the sidebar: `Proposer avec Koklo`, `Koklo propose…` then `Koklo propose… n /
  N` once Koklo answered, then `Relire N propositions` (it replaces the header's `Relire`; the empty app's welcome holds
  the button while nothing is written). A run started in another window shows there too. Once done, Koklo says how
  many proposals are to review and what it left out, with why; a failure says why in Koklo's words (the server's
  message), that the deliverable stays as it was, and offers `Ajouter une clé d'IA` (the Settings) for a missing or
  refused key, `Réessayer` otherwise. A module may still give its own `onPropose`.
- **Progress, honestly**: the items are written in one transaction when Koklo has answered, so `n / N` goes from 0 to N
  at once; a count that moves item by item needs the writing on a queue (follow-up KO-1262). Below 620 px the shell
  hides the sidebar's entries, the button with them: only the welcome offers the proposal there (follow-up KO-1263).
- **Tests**: `core/kit/test/deliverable-proposal.test.ts` (generated operations and a valid module, the strict schema
  and the sources, at most 8 a section with the rest left out, the retry and what still fails, items already there,
  refused while writing and a stale run, no AI, a pasted key, a signed version, a proposal passed by the caller);
  `modules/data/test/propose.test.ts` (what Data reads and tells Koklo, at most 8 tables from a Functional spec of 6
  groups, all to review, the salon's model and its diagram, refused while writing); `core/llm` (the simulated salon);
  `apps/api/test/data.integration.test.ts` (no key: refused with `kit.error.agentUnavailable`, nothing written, the
  run failed; with the simulated model: 6 tables, 31 fields, 4 domains to review, the run in `data_runs`, a second
  "Complet" adds the sample sets and keeps the tables, the client refused); the shell's window tests (welcome and
  dialog, the button while Koklo writes and after, a run started elsewhere, no key and the Settings).

---

### KO-1306 · Review, freeze and compare an engine deliverable (Data through the whole circuit)

**Module** `review`, `versions`, `data` · **Size** M · **Status** In review · **Depends on** KO-1305

**Screens**: `FinRelectureGroupe`, `FinVersionsPrete`, `FinChangements*`.

**Why**: the same circuit as the Functional spec: the team reviews Koklo's proposals, freezes, and each version
shows what changed.

**To build**

- Review: the Data card, its domains, "Accepter les 6"; a proposal page showing the item's sheet instead of criteria,
  with "Modifier dans Données" (editing stays in the module).
- Freeze and reopen Data from the folder, through the `framing` participation.
- Versions' Changes tab: engine items added, changed and removed, with the sheet's lines before and after; the
  version's elements list the new tables.

**Acceptance criteria**

- Given 6 proposed tables, when Awa accepts the domain "Réservations", then 2 are reviewed and the Review's count drops.
- Given Data frozen in v0.1.0 and a field added in v0.2.0, then the Changes tab shows `rendez_vous` modified, with the
  field added.

**Built** (decisions to confirm with Jo):

- **The Review reads Data as it reads the Functional spec.** Nothing was special-cased: the Data card, its domains
  (`tables/reservations`…) with "n sur N" and their state, "Accepter les 2" and the counts come from the engine's
  generated operations, which `review.overview` already named (KO-1302). What changed on screen: an item's number is its
  key without its section (`rendez_vous`, not `tables.rendez_vous`; the operations keep the full id), the number column
  widens for such keys, and the end banner says "Les Données peuvent maintenant être figées pour v0.1.0" / "Ouvrir les
  Données".
- **A proposal's page shows the item's sheet instead of criteria** (`DeliverableSheet` of `@koklo/ui`: the rows, then
  "Champs" and its fields, `→ clientes` in the accent), with "Prévu pour" and Koklo's reason as for a feature.
  "Modifier" becomes "Modifier dans Données": it opens the table's page in the Data app (`reviewProposal` now gives
  `open: { app, path }`); the Review never edits an engine item. "Écarter" says the proposal does not enter Données.
- **KO-1260 folded in: the server says the module's keys.** `reviewProposal` translates its sheet (labels, values,
  columns, cells that are keys of the module, e.g. `data.type.timestamp` → "date et heure") with `ctx.t`, so the three
  doors read the same words; an item's table may name its heading (`DeliverableTable.title`, Data's "Champs"). The
  window's own `item` keeps the keys (it translates them itself).
- **The Versions diff's lines** are the sheet's rows as "Rôle : …" (`kit.deliverable.line`) then each field as its cells
  joined (`note_interne · texte · Non`, empty cells left out), in the reader's language; a line keeps the row's key or
  the field's name as its id, so it compares the same in any language. The Changes tab lists them as the Functional
  spec's criteria: `Données › Réservations`, `rendez_vous`, "Modifié", "1 ligne sur 12", and the before/after page strikes
  or bolds the lines.
- **Changing a frozen table for a later version (the Kit part of KO-1256, needed by the acceptance).** After a freeze or
  a signature, an item only changes for a later version, as a feature does (ADR 0003): `<module>.updateItem` takes
  `forVersion` (an unsigned version above the item's where the deliverable is open) and writes the item's evolution
  through `ctx.spec.write({ evolution })`, `baseVersion` being its revision (0 for the first); `<module>.item` takes
  `at` and gives the item as that version holds it, with `planned: { version, revision }`; `<module>.diff` reads the
  latest evolution up to each version. The signature folds them as it folds features'. The window and the Data editor
  do not offer it yet: a table frozen in v0.1.0 is changed for v0.2.0 on the MCP and agent doors only (KO-1256, now the
  screen part).
- **Freeze and reopen from the deliverable's window**, through the Framing's operations and the `framing` participation
  wired by KO-1302 (`framing.freeze`, `framing.reopen` with `deliverable: data`): whoever holds `framing.manage` sees
  "Figer pour v0.1.0" once the deliverable holds an item, nothing is left to review and Koklo is not writing, then
  "Rouvrir" beside "Figé le 6 févr. · dans v0.1.0" while the version is not signed; what happened or why it was refused
  (the Framing's message) is said under the header, and the Framing folder, the Review and the desktop read again. It is
  the engine's window, so Technical and Architecture get it too. The Framing folder itself has no freeze button (the
  Functional spec and the Design freeze from their own apps too).
- **Versions' elements**: an item of another deliverable shows its name after its title (`Rendez-vous · Données`) and the
  column says "Élément" once the list holds one; an engine item opens at `/<section>/<group>/<key>` (`-` for no group),
  the address the window reads (it was `/tables/rendez_vous`, which the window took for a group); a table changed for
  the version is listed "Modifiée" with `?at=0.2.0`, which the window does not read yet (KO-1256).
- **Tests**: `apps/api/test/data-circuit.integration.test.ts` (accepting "Réservations" reviews 2 tables and drops the
  Review's count by 2; the sheet of `rendez_vous` in French with no key left; freezing refused with 6 to review, then
  frozen and reopened; frozen in v0.1.0, `note_interne` added for v0.2.0: the diff says `rendez_vous` modified with the
  field added, and the elements of both versions); the Kit's translated sheet, `open`, the planned change and its diff;
  `modules/review/test/data.test.tsx` (card, domains, "Accepter les 2" and the sidebar's count, the sheet and "Modifier
  dans Données", axe); the Versions' Changes tab and before/after for `rendez_vous`, the elements with a table; the
  window's freeze and reopen, nothing offered while proposals wait or without `framing.manage`, a refusal said.
- Found and left: a table's before/after reads as lines of text, where its fields could be compared as a table
  (follow-up KO-1264).

---

### KO-1307 · Show Marie a plain-language summary of a deliverable (Data first)

**Module** `core/kit`, `core/ui`, `data` · **Size** M · **Status** In review · **Depends on** KO-1306

**Screens**: `FinMarieDonnees`.

**Why**: Marie signs the whole version; she reads what is recorded about her clients in her words, with nothing to
validate.

**To build**

- The summary (`data/summary.yaml`): Koklo writes it when the deliverable is frozen, or on request ("Réécrire le
  résumé"), in the project's language, without jargon, 2 to 6 points; the team edits it in a "Résumé pour Marie"
  section.
- The client page in "Votre projet": title, lead, "Pour information : vous n'avez rien à valider ici. Votre signature
  de la version couvre l'ensemble.", the points, "Résumé en clair écrit par Koklo." with the team's line, "Voir le
  document complet" (a read-only view without YAML) and "Un mot pas clair ?" (Koklo with the summary as data).
- Shown once a version holding the frozen deliverable is handed to her.

**Acceptance criteria**

- Given Data frozen and v0.1.0 with Marie, then "Vos données" shows its points and no button to validate.
- Given the signature, then it is not conditioned on Data.

**Operations**: `data.summary`, `data.writeSummary` (asks Koklo), `data.updateSummary` (`data.write`),
`data.clientSummary` (the client).

**Built** (decisions to confirm with Jo):

- **One Kit helper, declared with the deliverable.** A `summary` section now needs `defineDeliverable`'s `summary`
  (`{ instructions }`, and the reverse), which generates `<module>.summary` (read), `<module>.writeSummary` (an
  `asksKoklo` write, Koklo called in its `prepare` as the proposal of KO-1305), `<module>.updateSummary` (the team,
  `baseVersion` null for the first one) and `<module>.clientSummary` (`core/kit/src/deliverable-summary.ts`), adds the
  kind `<module>.summary` to the entities and a third permission, `<module>.clientRead`. Technical and Architecture get
  all of it by declaring their `summary` section.
- **Koklo's summary.** The Kit's frame (plain words for a client who validates nothing, a lead and 2 to 6 points, no
  technical term, nothing the data does not state), then the module's instructions (Data's:
  `src/agent/summary.ts`, the four questions kept, lost, where, how long), the deliverable's items as data (title,
  group, sheet rows and table in the reader's language); the core's frame already asks for the project's language. An
  answer with fewer than 2 points is refused (`kit.deliverable.summary.error.badAnswer`); an empty deliverable too. An
  agent may pass its own `summary`. `written_by` is `koklo`, or the name of the person who changed it last.
- **When Koklo writes it.** On request (`Réécrire le résumé`) and right after a freeze made from the deliverable's
  window: the window reads the summary and asks Koklo unless the team wrote it (a summary changed by hand stays, the
  button replaces it). A freeze made over MCP or by Koklo's door does not write it: follow-up KO-1266. The summary is
  one file per deliverable, not per version (follow-up KO-1267 for what a signed version keeps).
- **The team's section** is drawn by the engine's window for any deliverable (`SummarySection` of `@koklo/shell`,
  unless the module gives its own `summary` kind): the lead, the points as cards two a row (`DeliverableSummaryCards`),
  the banner `Marie le lit dans Votre projet › Vos données, pour information : rien à valider.` (or `le lira` before the
  handover; the client's first name from `projects.people`, `Votre client` without it), who wrote it and when,
  `Modifier` (the lead and 1 to 6 points, a point removed or added) and `Réécrire le résumé`. The section is titled
  `Résumé pour le client` rather than the engine board's `Résumé pour Marie`, as the client is not always Marie.
- **The client's permission.** Data joins the client's space (`defaultModules`, migration
  `0036_data-in-client-spaces`, `spaces: ["product", "client"]`); her roles hold `*.clientRead` and withhold
  `data.read`, `technical.read` and `architecture.read` (`AGENCY_DELIVERABLES` in the space templates), so every team
  operation still answers 403 to her, writes included, and she reads only `data.clientSummary`.
- **Her page** (board FinMarieDonnees): Data's `clientGroup` joins `idea` at the validation stage (`/data`,
  `/data/document`, `/data/document/$section/$item`), its section draws `Comment l’agence le construit › Vos données`
  only while a version handed to her holds the Data frozen and has a summary (the Functional spec's rule,
  `clientVersionOf`, now also in the Kit). The pages are the shell's `DeliverableClientScreen` and
  `DeliverableClientSection` with the module's view (`view.client`: title, group, icon) and `DeliverableClientSummary`
  of `@koklo/ui`: title, lead, `Pour information : vous n’avez rien à valider ici. Votre signature de la version couvre
  l’ensemble.`, the points as terms, `Résumé en clair écrit par Koklo.` (or `par l’équipe.`) with `Document de
  l’équipe : 6 tables, 31 champs, figé le 6 févr.`, `Voir le document complet` (her version's items 8 a page with their
  part, then an item's sheet in her words; never the file, Koklo's reasons or the review) and `Un mot pas clair ?`
  (Koklo's panel, the page's subject naming `data.clientSummary`). No attention on her desktop, no button to validate.
- **Signature.** Data declares no `validation` participation: the API test signs v0.1.0 with the Data neither frozen
  nor summarised.
- **Simulated AI**: `core/llm/src/testing/summary-answers.ts` answers Marie's 4 points for the Data and the
  technique's 4 points of the demo for a Technical summary (ready for KO-1308). Seed `data-fige` now holds Koklo's
  summary.
- **Tests**: `core/kit/test/deliverable-summary.test.ts` (the operations and permissions, the definition's checks, the
  frame and the sources, an agent's summary and the team's change, the client's read before and after the handover,
  `clientVersionOf`), `modules/data/test/summary.test.ts`, the module's manifest and client roles, `@koklo/llm`'s
  simulated summaries, `@koklo/ui` (the client page with axe, the cards), `core/shell/src/deliverable/summary.test.tsx`
  (the section, `Modifier`, `Réécrire`, the summary after a freeze and not over the team's, the client's page, document
  and sheet, nothing before the handover), and `apps/api/test/data-summary.integration.test.ts` (Koklo's 4 points once
  frozen, nothing for her before `versions.submit`, then the points, 6 tables · 31 fields and the document; the team's
  change; every team operation 403 to her; her signature with the Data open). Two comments of KO-1305 and KO-1306 that
  quoted French in double quotes now use backticks (the English comments check failed on them).
- Found and left: one header per module in her sidebar once Technical joins (KO-1265), the summary written whatever door
  freezes (KO-1266), the summary a signed version keeps (KO-1267).

---

### KO-1308 · Open the Technical app: stack by role, requirements, environments

**Module** `technical` (new) · **Size** M · **Status** In review · **Depends on** KO-1307

**Screens**: `FinTechnique`, `FinTechniqueEnv`, `FinMarieTechnique`.

**Why**: the coding agent needs the stack, what the site must hold, and where it runs, decided before the first
ticket.

**To build**

- `modules/technical` (previewed, the Kit's Technical look), sub-title "Comment le site est construit". Sections: Stack
  (groups by role: Interface, Serveur, Données, Services externes; Rôle, Choix, Pourquoi; a choice still open shows
  "À trancher"), Exigences (measurable, by category), Environnements (flat: address, deployment, data set, secrets
  named and never shown; a pasted secret value is refused, reusing `core/spec-format`'s secret check).
- `technical.propose` reads the Functional spec, Data and the organization's defaults.
- The summary for Marie, "La technique, en clair".

**Acceptance criteria**

- Given an environment with a live payment key pasted, then the save is refused.
- Given Technical frozen, then Marie reads "La technique" with its points.

**Operations**: the generated `technical.*`, `technical.propose`, the summary operations.

**Built** (decisions to confirm with Jo):

- **A thin module on the engine, like Data.** `modules/technical` declares `defineDeliverable` with four sections:
  `stack` (grouped by role's family: Interface, Serveur, Données, Services externes), `requirements` (grouped by
  category: Performance, Disponibilité, Accessibilité), `environments` (flat) and `summary`. No API section yet: KO-1309
  adds it between Stack and Exigences, with the `technical.operation` kind the format already declares. The manifest
  spreads the engine's operations and participations, `requires: ["framing"]`, the Kit's Technical look (`terminal`,
  `#262a33`), no desktop tile (the Framing folder's Technical tile opens it, as KO-1304 made every tile do); one screen
  renders the engine's `DeliverableWindow` with the module's view. Sub-title `Comment le site est construit`.
- **The items.** A choice (`tech/stack/<id>.yaml`) is its role (the list's `Rôle`), its status, its choice (`Choix`) and
  its reason (`Pourquoi`); written without a status, a choice named is settled and none is open, which shows
  `À trancher` in the list and the sheet, with `Options envisagées` when Koklo or the team listed them. Its key is the
  role in words joined by `_` (`paiement`). A requirement (`nfr/NFR-nnn.yaml`) is its title (`Exigence`) and measurable
  target (`Mesure`), numbered after the highest `NFR-nnn` ever used. An environment (`tech/environments/<id>.yaml`):
  `Environnement`, `Adresse` (mono), `Mise en ligne`, and on its sheet `Données`, `Secrets` (names, or `Aucun secret`)
  and `Notes`. Measures: `8 choix · 6 exigences · 3 environnements`.
- **Secrets named, never shown.** Two refusals. The module refuses a secret that is not a variable's name
  (`technical.error.secretName`, by its position: the value pasted is never repeated). And the host now refuses a secret
  value anywhere in the spec, for every module and door: `ctx.spec.write` in `core/sync` runs `core/spec-format`'s
  `findSecretPaths` (TK-115) before writing, `kit.error.secretValue` with the fields' pointers (`data.notes`), never the
  value. A module imports only the Kit, and the Kit cannot import `core/spec-format`, so the host is where the detector
  can be reused; the in-memory specs of the modules' tests do not run it (the API's tests do). A pushed file is not
  checked yet (follow-up KO-1269).
- **Koklo's proposal** (`technical.propose`, the Kit's helper of KO-1305, `technical_runs`): Koklo reads the Functional
  spec of the version, the data model through `data.diagram` when Data is on (domains, tables, links), and the
  organization's defaults, which are only its language and time zone today (an organization's usual stack is follow-up
  KO-1268). A choice's own reason travels as `reason` in Koklo's answer, since the Kit's `why` is Koklo's reason for
  proposing it. "L'essentiel": at most 10 choices, 6 requirements, 3 environments. An environment whose secret Koklo
  gives as a value is left out by the checks. The simulated model (`core/llm/src/testing/technical-answers.ts`) answers
  the salon's stack with the SMS left `À trancher` between Brevo and Twilio (Koklo suggests and never locks), the 6
  requirements and 3 environments; "Complet" adds monitoring.
- **Marie's summary.** The summary instructions hold `The deliverable is the technical stack`, which KO-1307's simulated
  answer already recognised: `La technique`, `Comment votre site est construit et mis en ligne.` and its 4 points. Her
  page is the shell's client screen under `Comment l’agence le construit › La technique` (`/technical`), shown once a
  version holding the technique frozen is handed to her; she validates nothing, no `validation` participation.
- **Spaces.** `technical` joins the product and client templates' `defaultModules`, and migration
  `0037_technical-in-spaces` adds it to the spaces already made (one migration for both templates). The client's roles
  hold `technical.clientRead` alone (`technical.read` was already withheld by KO-1307).
- **Previewed.** `technical` joins `PREVIEW_MODULE_IDS` (`technical` without `framing` stops the process), `dev.env`,
  the staging manifest, the README and `docs/guides/preview-modules.md`, and is registered in the API and the worker.
- **The Review** names the deliverable in its end banner: `La Technique peut maintenant être figée pour v0.1.0`,
  `Ouvrir la Technique`; the rest (the card, the groups, the sheet, `Modifier dans Technique`) is the engine's.
- **Seed**: `technical-salon` (being framed, the SMS still to settle) and `technical-fige` (boards FinTechnique,
  FinTechniqueEnv and FinMarieTechnique: frozen for v0.1.0 on 6 Feb. with Koklo's summary, then v0.1.0 being built).
- **Drifts to date with the boards** (KO-1312): items are in key order (KO-1259), so the stack's services read
  Hébergement, Paiement, SMS and the environments Développement, Production, Recette, where the boards keep the order
  written; FinMarieTechnique's footer says `figée le 5 févr.` (feminine, and a day before the team's board), where the
  shell says `figé le 6 févr.` with the measures in words; the engine's frozen chip keeps its `verified` icon.
- **Tests**: the module's manifest, catalogs, operations (counts, the open choice, settling it, `NFR-007`, the
  environments' sheet, the secret refused by its position), proposal (what Koklo reads, with and without Data, the
  salon's 17 items to review, a secret value left out), summary and window (the sidebar's sections and groups, the
  stack's `À trancher`, the environments' sheet, axe), run on the real operations over the in-memory spec; `@koklo/llm`'s
  simulated technique; `apps/api/test/technical.integration.test.ts` (Koklo's 17 proposals and `technical_runs`, a live
  key refused in the notes, among the secrets and in a connection address with nothing written, Marie reading
  `La technique` only once frozen and handed, every team operation 403 to her, the closed lists equal to the format's);
  the seed's `technical-fige`; the preview flag.
- Found and left: an organization's usual stack (KO-1268), a secret in a pushed file (KO-1269), writing the technique
  by hand in its window (KO-1270; today over MCP, Koklo's door or the Review).

---

### KO-1309 · Define the API by zone and generate each operation's contract

**Module** `technical` · **Size** M · **Status** In review · **Depends on** KO-1308

**Screens**: `FinTechniqueApi`, `FinTechniqueOperation`.

**Why**: the sheet is the source of truth and the contract is generated from it: the coding agent never guesses an
input.

**To build**

- API section: groups = zones (Créneaux, Rendez-vous…); columns Opération, Appel (`GET /creneaux`), Qui.
- The operation page: sheet (zone, call, who, reads or writes, input and output fields linked to Data fields), then
  "Contrat généré": the oRPC route with zod input and output, from a pure `contractOf(operation, tables)`.
- Checks: a field missing from Data, an operation nobody calls.

**Acceptance criteria**

- Given `rdv.create` using `creneau_id`, then the contract types it as a uuid from Data.
- Given a field unknown to Data, then the sheet warns and names it.

**Operations**: `technical.contract` (read).

**Built** (decisions to confirm with Jo):

- **The API section** sits between Stack and Exigences (`api`, icon `api`, `Les opérations, par zone. La fiche fait foi,
  le contrat est généré.`): groups are the zones (`tech/groups.yaml`, section `api`), columns `Opération`, `Appel` (mono)
  and `Qui`. The `technical.operation` kind is the format's (`api/endpoints/<zone>.<verb>.yaml`); `OperationInput`
  rewrites it for the module (a call is `METHOD /path` with `GET`, `POST`, `PUT`, `PATCH` or `DELETE`; a field names
  the Data field it carries, `<table>.<field>`, or its own type). Left out, the access comes from the call: `GET` reads,
  the others write. A new operation's key is the `<zone>.<verb>` given, else its zone and its call's verb
  (`POST` → `create`, `GET` → `get`, `PUT` → `set`…). Measures: `8 opérations` with the rest.
- **The operation's page**: the sheet says `Zone`, `Appel`, `Qui`, `Accès` (`Lit les données`, `Écrit des données`,
  `Interne au site`) and `Appelée par` (its features), then `Champs` (Champ, Sens, Donnée ou type, Obligatoire, Note),
  a Data field as `→ rendez_vous.creneau_id` in the accent. Under it, the sheet's checks then `Contrat généré`.
- **`contractOf(operation, tables)`** (`src/domain/contract.ts`, pure): `oc.route({ method, path })` then
  `.input(z.object({…}))` and `.output(z.object({…}))`, one field a line. Types from Data: uuid, text (`.max(n)` when
  known), integer, decimal, boolean, timestamp (`z.iso.datetime()`), date, time, enum (`z.enum` when its values are
  known), json (`z.unknown()`); a reference is always `z.uuid()`. A field is required unless the sheet, else Data, says
  otherwise (`.optional()`). A field of its own is typed from its type; a Data field that does not exist from its own
  type, else `z.unknown()`, with a comment. oRPC's path takes its parameters in braces (`/rendez-vous/:id` →
  `/rendez-vous/{id}`), where the board writes the sheet's path; the route's name is the key with `_`
  (`rdv_create`). The code's comments are in the reader's language (`// généré depuis la fiche`).
- **`technical.contract`** (read, `technical.read`, three doors) reads Data through `data.diagram` and `data.fieldsFor`
  with the person's own rights, and answers the contract, `data` (`read`, `empty` or `unavailable`), `missing` and
  `uncalled`. **Checks**: a Data field the sheet names that Data does not hold is named on the sheet (`Absent des
  Données : rendez_vous.motif.`); an operation is called by nobody when it names no feature (`Aucune fonctionnalité du
  Fonctionnel n’appelle cette opération.`). While Data holds no table, or cannot be read (off, or no `data.read`),
  nothing is checked and the sheet says so, so the board's seed (Technical alone) shows no false warning.
- **The engine**: a section view may give `itemDetail`, drawn under an item's sheet (not on the YAML view), with the
  module's `call` (`@koklo/shell`); `@koklo/ui` has `DeliverableNotices` (amber lines, `warning` icon, full contrast); an
  item kind may give its `keyPattern`, so Koklo's `rdv.create` is kept (the Kit's proposal kept only `a-z0-9_-` keys).
- **Koklo** proposes the API with the rest: its instructions describe the zones and operations (only fields the data
  model holds), it now reads each table's fields (`data.fieldsFor`, `## Fields`), and "L'essentiel" holds at most 12
  operations (40 "Complet"). The simulated model answers the salon's 8 operations in 4 zones from the board's texts:
  25 proposals to review instead of 17.
- **Seed**: `technical-salon` and `technical-fige` hold the 4 zones and 8 operations (`SALON_OPERATIONS`): every field
  they name exists in the salon's Data (checked over Postgres); the opening hours have no table, their fields carry
  their own type.
- **Drifts with the boards** (KO-1312): the operation's header shows its key (`rdv.create`) where FinTechniqueOperation
  shows the call in mono and the trail the call too (the engine gives an item's key there); the sheet holds more rows
  than the board's `Appel` and `Qui` (the ticket's zone, access and fields); the board's contract is elided
  (`/* … */`), ours holds the fields; the path's braces above.
- **Tests**: `test/contract.test.ts` (creneau_id a uuid from Data, a reference whatever its type, every type, a missing
  field once with its comment, a name quoted, the key); the module's operations (zones and counts, the sheet, keys and
  access, the contract with Data, the unknown field and the uncalled operation, Data empty or off, not found), proposal
  (fields read, the 8 operations with their keys), window (the zone's list, the page with its contract, the warnings,
  axe); `@koklo/llm`'s simulated API; `apps/api/test/technical.integration.test.ts` (every salon operation's contract
  finds its fields in Data, rdv.create typed, a field unknown to Data named, 403 to Marie, 404, the access list equal
  to the format's); the seed's `technical-fige` paths.
- Found and left: enum values and text lengths are not in `data.fieldsFor`, so the contract types them `z.string()`
  (KO-1271); "nobody calls" reads the operation's own features, not whether they exist or a screen calls it (KO-1272);
  writing an operation by hand joins KO-1270.

---

### KO-1310 · Open the Architecture app: schema, components by layer, decisions, flows

**Module** `architecture` (new) · **Size** M · **Status** In review · **Depends on** KO-1309

**Screens**: none (boards to draw, KO-1252).

**Why**: how the site is cut into parts, how they talk and why: the last piece the coding agent needs.

**To build**

- `modules/architecture` (previewed, the Kit's Architecture look). Sections: Schéma (diagram: layers Utilisateurs,
  Applications, Services, Données et externes, components and their links, asynchronous dotted), Composants (groups =
  layers), Décisions (ADR: status, context, decision, consequences; `ADR-nnn.md`), Flux (steps from → to with a label,
  drawn soberly).
- `architecture.propose` reads Technical and Data.
- Checks: a component with no layer, a flow step to an unknown component (from the old `rule8-architecture.ts`).
- The summary for Marie.

**Acceptance criteria**

- Given the stack, then Koklo proposes the components by layer and one decision per choice settled.
- Given Architecture set aside, then the folder and the version's contents say so.

**Operations**: the generated `architecture.*`, `architecture.propose`, the summary operations.

**Built** (decisions to confirm with Jo):

- **A thin module on the engine, like Data and Technical.** `modules/architecture` declares `defineDeliverable` with
  five sections: `schema` (a `diagram` drawing `architecture.component`), `components` (grouped by layer:
  `architecture/groups.yaml`, section `components`, ids `utilisateurs`, `applications`, `services`, `donnees`),
  `decisions` and `flows` (flat) and `summary`. The manifest spreads the engine's operations and participations, adds
  `architecture.schema` (read, `architecture.read`), `requires: ["framing"]`, the Kit's Architecture look
  (`account_tree`, `#3f4a5a`), no desktop tile; sub-title `Comment le site est découpé`. The format 6 kinds of KO-1301
  are used as they are.
- **The items.** A component is its title, role, technology (the stack's choice) and links (`to`, a label, `async`);
  its list says `Composant`, `Technologie` (mono), `Rôle`, its sheet `Couche` (`Sans couche` when in none), then
  `Liens` (`→ api`, what passes, `Synchrone` / `Asynchrone`). A decision (`architecture/adr/ADR-nnn.md`, Markdown) is
  numbered after the highest `ADR-nnn` ever used, `proposed` unless said, its sheet `Statut` (`Proposée`, `Acceptée`,
  `Remplacée`), `Contexte`, `Décision`, `Conséquences` (paragraphs kept). A flow's sheet says its description and
  `Composants` (in order of appearance), then `Étapes` (N°, De, → Vers, Ce qui passe, Mode); the list counts its steps.
  Measures: `10 composants · 7 décisions · 3 flux`.
- **Schéma** (no board: it follows the Data diagram's look): the layers top to bottom as neutral bands, the layer's
  name in the violet accent (text only), each component a neutral box (title, technology in mono) that opens its page
  in Composants, a `Sans couche` band for components in none; then `Liens entre les composants` as the Data diagram's
  links table, an asynchronous link drawn with a dotted arrow and said `Asynchrone` (the links are a table, not lines
  between the boxes: drawing them is for the boards, KO-1252). A flow's page draws `Séquence` under its sheet: one line
  a step, `from → to` in neutral mono boxes, the label, dotted and `Asynchrone` when nobody waits.
- **Checks** (from `rule8-architecture.ts`): a link or a flow's step to a component that does not exist is refused on
  save (`architecture.error.unknownLink`, `architecture.error.unknownStep`, with the component and the step), so
  Koklo's answer keeps only what holds together; a component with no layer, and a link or step whose component was
  removed since, are flagged by `architecture.schema` (`issues`) on the schema and on the page concerned
  (`Vérifications`, the engine's amber lines), never broken. The old rule's features, tables and cited decisions have
  no field in format 6: follow-up KO-1274.
- **Koklo's proposal** (`architecture.propose`, the Kit's helper, `architecture_runs`): Koklo reads Technical's stack
  (`technical.items`, page by page, with the person's rights: each role with its choice, then `The settled choices (one
  decision each)` and `Still to settle (no decision)`), the API's operations, the data model (`data.diagram`) and the
  Functional spec; each read that fails is left out. **One decision per settled choice**: two roles settled with the
  same choice share one (the site and the salon's space, React + Vite), a role `À trancher` gets none and is left out.
  So the simulated model (`core/llm/src/testing/architecture-answers.ts`) answers the salon's 10 components (site de
  réservation, espace du salon, API, tâches pg-boss, PostgreSQL, Stripe, envoi de SMS, serveur VPS, clientes, équipe),
  one decision per distinct settled choice it reads (6 with the SMS open, 7 once Brevo is chosen, where the ticket's
  note said 4), and the 3 flows (réserver avec acompte, rappel SMS la veille, annulation); `Complet` adds monitoring.
  "L'essentiel": at most 12 components, 10 decisions, 4 flows.
- **Marie's summary**: `The deliverable is the architecture`, the simulated `L’architecture` with 4 points
  (`Deux portes, un seul site`, `Une réservation, pas à pas`, `Le rappel part tout seul`, `Tout chez l’agence`), her
  page under `Comment l’agence le construit › L’architecture` (`/architecture`) once a version holding it frozen is
  handed to her; she validates nothing.
- **Set aside** (the acceptance): the engine's framing participation already covers it; the integration test checks
  the folder's line `dismissed` with who and why, `dismissed` in `versions.get`'s contents, writes and Koklo refused
  while set aside, and setting aside refused once it holds items.
- **Spaces, preview, registration**: `architecture` joins the product and client templates' `defaultModules` (migration
  `0038_architecture-in-spaces`; the client's roles hold `architecture.clientRead` alone), `PREVIEW_MODULE_IDS`
  (`architecture` without `framing` stops the process), `dev.env`, the staging manifest, the README,
  `docs/guides/preview-modules.md`, the API and the worker. The Review's end banner names it (`L’Architecture peut
  maintenant être figée`).
- **Seed**: `architecture-salon` (being framed) and `architecture-fige` (frozen for v0.1.0 on 6 Feb. with the summary,
  then being built), from `src/demo/salon.ts` (10 components, 7 decisions with the SMS on Brevo, 3 flows).
- **Tests**: the module's manifest, catalogs, operations (counts and measures, a component's sheet and links, `ADR-008`,
  a flow's steps, the two refusals, the schema and its flags after a removal, one version), proposal (what it reads,
  page 2 of the stack, the settled and open roles, the salon's 19 proposals, a flow to an unknown component left out),
  summary and window (the bands with the accent in the layer's name only, a box opening its component, the links, a
  decision, a flow's sequence, the flags, axe); `@koklo/llm`'s simulated architecture;
  `apps/api/test/architecture.integration.test.ts`; the seed's `architecture-fige`; the preview flag.
- Found and left: a component or decision whose stack choice changed says nothing (KO-1273); flows' features and
  components' tables (KO-1274); writing the architecture by hand in its window (KO-1275); the boards (KO-1252).

---

### KO-1311 · Give the coding agent the fields and operations of the deliverables

**Module** `design`, `mockups`, `data`, `technical` · **Size** S · **Status** In review · **Depends on** KO-1310

**Screens**: `FinDesignFiche`, `FinMaquettesADessiner`.

**Why**: "Ce que l'agent de code reçoit" must give the real fields and operations, typed, not words.

**To build**

- The Design's brief reads a screen's "Données affichées" from `data.fieldsFor` (typed; a missing field is flagged):
  closes KO-1223.
- The Mockups Agent tab says "les champs du livrable Données": closes KO-1235. `koklo design pull` writes them, and the
  instructions name the operations the screen calls.

**Acceptance criteria**

- Given `Créneau.début` in Data, then S-04's sheet and `koklo design pull S-04` give it typed.

**Built** (decisions to confirm with Jo):

- **The brief reads Data through its own operations.** `design.brief` asks `data.diagram` whether Data holds a table,
  then `data.fieldsFor` with the sheet's names, both with the person's own rights (`ctx.call`). `data` is now
  `{ from, fields, typed, missing }`: `from: "data"` with each name's Data field (`table`, `tableTitle`, `field`,
  `type`, `required`, `note`, `reference`, `personal`, in the sheet's order; a table named alone gives all its fields)
  and the names Data does not hold in `missing`; `from: "screen"`, `typed` and `missing` empty where Data is off,
  holds no table or cannot be read, so the brief is as before (closes KO-1223). The sheet keeps its own list of names:
  Data types them, it does not replace them.
- **A sheet names entities, Data names tables.** `data.fieldsFor` now ignores accents in a field's name and takes a
  table in the singular (each word loses a final `s` or `x`): `Créneau.début` is `creneaux.debut`, `Employée.prénom`
  `employees.prenom`. It also answers `matched` (name by name, the table and fields each resolved to), which the brief
  needs to type the sheet's own names. On S-04, `Créneau.libre` and `Prestation.durée` (the salon's field is
  `duree_min`) are flagged: the board's words, not the salon's model.
- **The operations the screen calls** are those of the features it serves: a new read, `technical.operationsFor`
  (`technical.read`, three doors), gives the API's operations whose sheet names one of the features given, with their
  call, who and access, in key order. `design.brief` gives them as `operations` (empty where Technical is off). The
  format holds no link from an operation to a screen, so features are the only bridge.
- **The Design's sheet**: `Données affichées` shows, where read from Data, one name a line with its field and type in
  mono (`creneaux.debut · timestamp`) or an amber `absent des Données`; a new row `Opérations appelées`
  (`cre.list · GET /creneaux Lister les créneaux libres`) shows only when there are operations. Without Data and
  Technical the rows are exactly as before.
- **The Mockups Agent tab** says `les champs du livrable Données` when the brief reads them from Data, each field typed
  in mono under it and `absents des Données : …` (closes KO-1235); otherwise the sheet's line as before.
- **`koklo design pull`** writes them in `brief.md`: `## Data shown` says `From the Data deliverable, typed:` then
  ``- Créneau.début → `creneaux.debut`: timestamp, required``, a name Data lacks `not in the Data deliverable: ask
  before adding it`; a new `## Operations it calls` tells the agent to call these operations and only these, and that
  `technical.contract` gives each one's contract. `brief.json` holds all of it. These are the instructions the ticket
  asks to name the operations: the Mockups' drawing instructions (`instructions.md`) are about drawing and stay as
  they are.
- **Boards unchanged**: FinDesignFiche and FinMaquettesADessiner run on `/dev/shell`, whose demo project has no Data or
  Technical module, so the brief keeps `from: "screen"` and both compare as before. FinMaquettesADessiner's data drift
  now points to KO-1312 (a demo state with Data on) with the new reason; the board's line is what the tab says once
  Data is on.
- **Tests**: `modules/data` (Créneau.début and Employée.prénom found, the others unknown, `matched`), `modules/technical`
  (`operationsFor` for F-004 to F-006), `modules/design` (the brief typed from Data, Data empty or refused, the
  operations; the sheet's rows, axe), `modules/mockups` (the Agent tab's line and fields, axe), `apps/cli` (`koklo design
  pull S-04` writes `creneaux.debut` typed and the operations), and `apps/api/test/brief-deliverables.integration.test.ts`
  (over Postgres with the salon's Data and API: S-04 typed, `rdv.create` called; Data empty; modules off).
- Found and left: the brief reads every table and operation whatever version they are planned for (KO-1276); the
  sheet's data are typed by hand, with no suggestion from Data (KO-1277).

---

### KO-1312 · Finish the sprint: dark mode, phone, board comparison and the deliverables journey

**Module** `data`, `technical`, `architecture`, `e2e` · **Size** S · **Status** In review · **Depends on** KO-1311

**Screens**: all of the above, and `FinLivrablesSombre`.

**To build**

- Seeds and demo states for every board of the sprint (light and dark), registered in `docs/screens/index.json` and
  `e2e/screens/demo-states.ts`; drifts dated (`one-window-rule`, KO-1252 for Architecture).
- The phone layout of the engine and of Marie's page.
- `e2e/journey/deliverables.spec.ts` and its config, added to `test:journey`: Koklo proposes Data, Review, freeze,
  Technical, the API contract, the version goes to Marie, she reads both summaries and signs, the Changes tab shows
  them.
- Docs: a deliverable format guide, `preview-modules.md`, the modules' READMEs; the sprint marked in review.

**Acceptance criteria**

- Every board of the sprint is compared or carries a dated drift; the journey passes in `test:journey`.

**Built** (decisions to confirm with Jo):

- **The sprint's decisions, as built**: see the summary at the top of this file.
- **Demo states from the real modules.** The boards' states are not seeded screenshots: `/dev/shell?deliverables=fige`
  (`apps/web/src/dev/shell-demo-deliverables.ts`) runs the real Data, Technical and Architecture modules in the
  browser, over an in-memory spec keyed and written with `core/spec-format`'s own formats (`keyOf`, `emit`,
  `withPlannedFor`), seeded with the modules' `data-fige` and `technical-fige` (frozen in v0.1.0 on 6 Feb., then v0.1.0
  being built); `at=` opens a page, `who=marie` hands v0.1.0 to her. `apps/web` now depends on `@koklo/schema` for it
  (the dev pages only). `e2e/screens/demo-states.ts` adds the 12 boards' states, a dark twin of each, the Architecture's
  pages (no board, KO-1252) and Marie's pages (`client-data`, `client-technical`, light and dark).
- **Boards.** The twelve boards move from pending to compared (`pnpm e2e:screens FinDonnees* FinTechnique*
  FinLivrablesSombre FinMarieDonnees FinMarieTechnique`): 89 regions compared, 53 drifted, each drift dated with its
  ticket. The rules: `one-window-rule` (the sidebar inside the window: content 20 px to the left) and `full-width-rule`
  (the lists 20 px wider), `no-padlock rule (KO-012)` (the frozen chip's `verified` mark). The decisions: key order
  (KO-1259: the domains, the links, a group's tables, the environments), the YAML's English keys (KO-1301), the
  operation's key in its header and the fuller sheet and contract (KO-1309), Marie's sidebar holding `L’architecture`
  (KO-1252), her dock (KO-306), the version badge (KO-506), her footers' counts (KO-1307, KO-1308), and the diagram's
  search (new KO-1278). FinMaquettesADessiner's drift that waited for these seeds now points to KO-1311 (the Mockups demo
  has no Data; the line with Data is checked by the mockups tests).
- **Real gaps fixed rather than drifted**: the engine's lists and sheets (row heights, sunken table heads in regular
  weight, 18 px cells, the segmented switch without gaps, the summary's rows), the Data's diagram (boxes, the links
  label, the links table with its arrow column), the sample unit `jeux d’exemple` as the Data names them, and the
  Architecture's schema boxes, which axe refused (`label-content-name-mismatch`): a box is now named by what it shows.
- **KO-1265 folded in**: a sidebar section names its header (`group`, the message key); the shell gathers the sections
  whose headers read the same at the first one's place, in the deliverables' order, under one header. Marie reads one
  `Comment l’agence le construit` over `Vos données`, `La technique` and `L’architecture`.
- **Phone.** Below 620 px the engine's lists stack each row (`ko-table--stack`, the chevron dropped, the row opens), a
  long name wraps above its key, the sheet and Marie's summary points go to one column, and the section picker stays
  above the page. `e2e/a11y/dark.spec.ts` audits the deliverables' dark states and, on a phone, `dataTables`,
  `dataTable`, `technicalOperation`, `architectureSchema`, `client-data` and `client-technical`.
- **The journey** (`e2e/journey/deliverables.spec.ts`, `playwright.deliverables.config.ts`, seventh in `test:journey`):
  the Functional spec frozen; Koklo proposes the Data, Awa accepts each domain in the Review and freezes it from its
  window, Koklo writes the summary; the same for the Technical, and `Réserver un créneau`'s contract types `creneau_id`
  as a uuid from the Data; v0.1.0 goes to Marie, who reads both summaries under one header and signs; a field planned for
  v0.2.0 in `rendez_vous` (over `/rpc`, as the window does not offer it yet, KO-1256) shows in v0.2.0's Changes tab. Two
  people polling read about 1,200 times a minute each, the organization's default limit: the config raises the
  person's and the organization's limits (follow-up KO-1280).
- **Docs**: `docs/guides/deliverable-format.md` (the engine and format 6, for sprint 15), `preview-modules.md`, the
  three modules' READMEs (boards and operations), `e2e/README.md`.
- Found and left: the diagram's search (KO-1278), the window's sentences naming a deliverable without its article
  (`Données est figé`, KO-1279), the reads a working desktop makes (KO-1280).
