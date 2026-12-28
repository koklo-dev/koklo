# Reference screens

This folder holds one capture per mockup board: the reference that the coding agent and CI compare with the built
screen. Tickets cite boards by name (`FinIdee`, `FinTicketsSprint`…). Board names stay as they are in the mockups.

- File names: `<Board>.<variant>.png`, with variants `light`, `dark` and `phone` (1440 × 900 for `light` and `dark`
  unless the board says otherwise, 390 px wide for `phone`).
- `index.json` maps each board to its module, its tickets, the demo state that reproduces it and how it is compared.
- A changed capture is an interface decision: the pull request that changes it says so in its description.

## `index.json`

| Field | Meaning |
|-------|---------|
| `module`, `tickets` | Where the screen is built and which tickets cite the board. |
| `source` | Where the export reads the board: `engine` (the mockup engine and its preset) or `static` (`<Board>.dc.html`). |
| `variants`, `viewport` | The captures exported and compared. |
| `demoState` | The scenario of `e2e/screens/demo-states.ts` that opens the built screen as the board shows it (`/dev/shell` with the demo world, no API needed). |
| `seedState` | The `pnpm seed --state <name>` that holds the same data on a running stack, to look at it by hand. |
| `status` | `compared`: CI captures the screen and its compared regions must match. `pending`: the screen is not built yet; `reason` and `ticket` say why and who builds it. |
| `tolerance` | Share of a region's pixels allowed to differ (0.01 = 1 %), after pixelmatch's colour threshold of 0.1. |
| `regions` | Rectangles in board pixels compared on their own. `compared` fails above the tolerance; `drift` is a known difference with the follow-up that fixes it; `pending` is content a later ticket builds. Drifts and pending parts are measured and reported on every run, never hidden. |
| `regions[].shift` | `{ "x": -20, "y": 0 }`: where the built screen holds a part a layout rule younger than the board moved whole, in pixels from the board's place. The part is still compared. Only for `"ticket": "one-window-rule"` or `"full-width-rule"`, with a `reason`, and at most 40 px; a part moved for any other reason is a `drift` with its follow-up. Every run lists the shifts in the console and the report. |
| `masks` | Rectangles or `selector`s painted over in both images (content that differs on purpose), with a `reason`. |

Never raise a tolerance to make a check pass: fix the screen, or declare the region as a `drift` with its follow-up.

**Boards older than a rule.** The boards still draw the app's sections in a floating left bar beside the window and
plain window lights. Since 22/12/2026 the rule "one window, one block" ([ux-rules](../guides/ux-rules.md#one-window-one-block))
puts the sidebar and the contextual pane inside the window and glyphs in the lights; it wins over the boards. The parts
that move are `drift` regions with `"ticket": "one-window-rule"` (or compared with a `shift` when the block only moved),
and content that now runs to the window's edge
instead of stopping at 720 to 960 px uses `"ticket": "full-width-rule"`; a new board compared later does the same, and its pull
request lists them.
The consistency test (`pnpm --filter @koklo/e2e test`) fails when a board cited by a sprint 0 ticket is missing from
`index.json`, when a pending board or region or a shift has no reason or ticket, when a shift is for anything else than
those two rules or above 40 px, or when a tolerance goes above 2 %.

## Compare a screen with its board

```sh
pnpm e2e:screens FinBarres          # one board; no argument compares them all
open e2e/screens-report/index.html  # reference, actual and overlay side by side, with each region's share
```

CI runs the same comparison in the `e2e` job and uploads `e2e/screens-report` as the `screens-report` artifact.

## Export the captures

The mockups are private design source and are not in the repository; only their captures are. With a local copy of
the mockup folder (`engine.html`, `boards.json` and the static `*.dc.html` boards):

```sh
KOKLO_MOCKUPS=/path/to/finition pnpm --filter @koklo/e2e screens:export            # every board with a source
KOKLO_MOCKUPS=/path/to/finition pnpm --filter @koklo/e2e screens:export FinBarres  # one board
```

The export renders each board in Chromium with a small runtime of ours (`e2e/screens/mockup-runtime.js`), the same
fonts as the app (`@fontsource`), the pointer kept out of the page and hover handlers off, so a capture shows exactly
the board's preset.

Text must not depend on the machine. The exports and the comparison launch Chromium with the same flags
(`CAPTURE_BROWSER_ARGS` in `e2e/screens/screens-index.ts`: grayscale, unhinted text), because Chromium on Linux
otherwise takes antialiasing and hinting from the host's fontconfig, and every rendered character comes from a bundled
font: keyboard keys and arrows that Instrument Sans lacks (⌘, ↵…) are added to it by `core/ui/src/styles/keys.css`.
A character drawn with a system font differs between machines; give it a bundled face rather than a tolerance.
