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
