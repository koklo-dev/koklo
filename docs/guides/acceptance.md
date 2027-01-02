# The acceptance, from the CI to the client's signature

Sprint 10 (KO-1001 to KO-1013) tries a built version before it goes live: Koklo proposes the campaign (`R-1`) from the
signed version, the CI and the team play its scenarios on the test environment, the client plays her few trials in
"Vos essais", the team classifies what comes back, Koklo writes the release notes, and only the client signs the
acceptance report. Her signature is tied to a commit and turns green the release pull request's `koklo/version` check.
The module and its screens are described in [modules/acceptance/README.md](../../modules/acceptance/README.md); this
guide is for the people who wire a project's repository to it.

## What the campaign tries

- **One scenario per acceptance criterion** of the signed version, numbered `TS-<feature>-<criterion>` (`TS-016-1` for
  the first criterion of F-016), grouped by the Functional spec's groups ("Parcours"). The same signed version always
  gives the same scenarios: Koklo computes them, it never invents one.
- **A test proves a scenario by its tag**: `@TS-016-1` proves criterion 1 of F-016, `@TS-016` proves every criterion
  of F-016 at once. The tickets' briefs ask the agents for the criterion's tag. A tag may sit in the test's name, its
  class name, or a JUnit property (`<property name="tag" value="@TS-016-1"/>`).
- **A scenario no test carries is played by the team** ("Équipe"): `Passé`, or `Échoué` with a word of explanation,
  on the feature's page or with `acceptance_recordResult`.
- **The client's trials are few and in her words**: at most two a group, four steps each, about three minutes. The
  team edits, removes or adds them before and during the campaign.

## The CI step

The job that deploys the test environment runs the tests against it, then reports them for the commit it deployed,
with the full commit (GitHub takes a check run on a full commit only):

```yaml
  acceptance:
    needs: deploy-staging
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: pnpm install --frozen-lockfile
      - run: pnpm playwright test --reporter=junit
        env:
          BASE_URL: https://recette.example.test
          PLAYWRIGHT_JUNIT_OUTPUT_NAME: test-results/junit.xml
      - run: koklo acceptance report --junit test-results/junit.xml
        if: always()
        env:
          KOKLO_URL: https://koklo.example.test
          KOKLO_TOKEN: ${{ secrets.KOKLO_TOKEN }}
          KOKLO_PROJECT: <project id or name>
          # GITHUB_SHA and GITHUB_REPOSITORY give --sha and --repository.
```

`koklo acceptance report` sends every test with its outcome and tags (`acceptance.reportRun`, one `acceptance.changed`
for the whole run) and prints where the campaign's scenarios stand; it exits 2 when a scenario fails, 1 on a wrong
call. The token is a person's agent token holding `acceptance.manage` (an Owner, an Admin or a Developer: "Agents" ›
"Brancher un agent", or `agents.createToken` on the screen); a project token for the CI is KO-1053.

While the campaign runs, its commit follows the latest run: a failing scenario opens a return to classify, and the
trials and team results of a feature a defect fixed since they were played go back to "À rejouer". Once the report is
sent, the campaign stays on its commit: a newer run is kept and shown, never taken, until the report is withdrawn and
sent again. A run of another repository than the campaign's is refused.

## The check to require

Koklo publishes the check run `koklo/version` (titled `Koklo · recette signée`) through the GitHub App, on the
repository the campaign tries: running on the commit an open campaign tries, **green** on the commit the client
accepted, **red** on the head commit of any other pull request towards the default branch, each time it is opened,
pushed to or reopened ("Ce commit n’a pas de procès-verbal signé"). A refused report never turns it green.

Require it on the production branch: Settings › Branches › the default branch › Require status checks to pass ›
`koklo/version`. The release pull request then cannot merge a commit the client did not accept. Without the GitHub App
on the repository, the report page says the check cannot be published.

## What Koklo never does

- **Tag**: its only tags stay the signed versions' `spec-vX.Y.Z`; release-please tags `vX.Y.Z` when the release pull
  request merges on `main`. There is no acceptance tag: the signed report lives in Koklo's tables and in the check run.
- **Merge**: there is no operation for it; a person merges on GitHub, and branch protection holds the line.
- **Deploy**: the CI deploys; Delivery (sprint 11) follows the deployment read-only and sets the version `delivered`.
- **Sign**: `acceptance.sign` is the client's own (`acceptance.sign`, client side only) and `humanOnly`: no agent token
  is offered it on MCP nor served it on any door, not the team's, not one of hers, and not Koklo's. Her answers to her
  trials (`acceptance.markWorks`, `acceptance.sendReturn`) are hers alone too.

Koklo proposes, a person decides: the campaign, a return's class, the release notes and the report all wait for a member
of the team, and the irreversible steps (opening the campaign, sending the report) wait for their person's confirmation
when an agent asks over MCP.

## The reading budget

An open desktop already reads about 266 times a minute against a person's limit of 300 (KO-1282). The acceptance adds
no polling: one `acceptance.changed` per write (one per CI run), reaching only the acceptance's queries; the sidebar,
the overview and the desktop's card share one read of `acceptance.overview`. The acceptance journey
(`e2e/journey/acceptance.spec.ts`, ninth of `pnpm --filter @koklo/e2e test:journey`) counts each person's calls and
fails, with the count, when one person's busiest minute goes above 240.

## Preview

`acceptance` is a preview module (`KOKLO_PREVIEW_MODULES`, with `versions` and `tickets`, which it requires): on in
development and on staging, off in production. It stays previewed with the rest of v0.4.0 (Tickets, Agents, Versions,
Design) until Delivery is built in sprint 11, and they leave preview together.
