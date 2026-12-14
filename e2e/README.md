# End-to-end tests

Browser and full-stack tests that run Koklo as a user would: the stack launcher, the screen scenarios and the
comparison of screens with their reference boards. They use the fakes (`@koklo/domain/testing`,
`@koklo/llm/testing`), which shipped code never imports.

`@koklo/e2e` runs with Playwright against the production build of the web app, with the API mocked in the page
(`tests/api-mock.ts`), so no server or database is needed:

```sh
pnpm build
pnpm --filter @koklo/e2e exec playwright install chromium   # once
pnpm --filter @koklo/e2e test:e2e
```

CI runs them in the `e2e` job of `.github/workflows/ci.yml`.

## Screens against their boards (KO-014)

The `screens` project (`screens/screens.spec.ts`) opens each built screen in its board's demo state and compares it,
region by region, with the reference capture in `docs/screens` (pixelmatch). It runs on its own production build that
also holds the development pages (`dist-screens`, built by the Playwright web server with `VITE_KOKLO_DEV_PAGES=1`),
because the boards' demo world lives on `/dev/shell`. The deployed build never has these pages.

```sh
pnpm e2e:screens                  # all boards; `pnpm e2e:screens FinBarres` for one
pnpm --filter @koklo/e2e test     # consistency of docs/screens/index.json and the comparison rules (no browser)
```

The `a11y` project (KO-025) runs on the same build: `a11y/axe.spec.ts` audits every board state of `index.json` with
axe (WCAG 2.2 A and AA, best practices) and fails on a serious or critical violation; `a11y/keyboard.spec.ts` uses
the desktop with the keyboard alone (open Idea, write, close, back on its tile; Tab order; Skip to content; ⌘K, ⌘J,
Escape; Ctrl+` between windows; the dock back on focus in full screen; the focus ring in light and dark).

```sh
pnpm --filter @koklo/e2e exec playwright test --project a11y
```

The report (`screens-report/index.html`) shows reference, actual and overlay side by side with each region's share of
differing pixels. See `docs/screens/README.md` for `index.json`, tolerances and exporting captures.
