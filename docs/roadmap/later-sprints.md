# Sprints 4 to 14 · overview

These sprints are broken down into tickets one sprint ahead, from their boards. This file sets their content and
their reference screens.

## v0.2.0 · Frame and get it signed

| Sprint | Content | Modules | Reference screens |
| --- | --- | --- | --- |
| 4 · Framing and Functional | Framing folder (free deliverables, "Suggéré ensuite", Freeze, "Pas pour cette version"), Functional spec in groups, features and criteria, list model, search, Planned for | `framing`, `functional` | `FinCadrage*` |
| 5 · Review and validation | Review per deliverable then per group, Koklo beside the review (the generic side-by-side view is KO-209, sprint 2); Marie validates per group, opens each feature, requests a change, the team answers; "Comment l'agence le construit" summaries | `review`, `functional` | `FinRelecture*`, `FinKokloACoteRelecture`, `FinMarieValider*`, `FinMarieGroupeListe`, `FinMarieFonctionnalite`, `FinMarieChangement`, `FinMarieReponse` |
| 6 · Versions | Parallel versions (ADR 0003), version selector, Planned for, submit, sign, `spec-vX.Y.Z` tag, Changes tab, "Ce qui change" for Marie | `versions` | `FinVersions*`, `FinPar*`, `FinChangements*`, `FinMarieToutValide`, `FinMarieSigner*`, `FinMarieCeQuiChange*` |

## v0.3.0 · Define the interface

| Sprint | Content | Modules | Reference screens |
| --- | --- | --- | --- |
| 7 · Design | Design system proposed by Koklo, reviewed, then editable by hand (inspector), supports, screen list proposed then validated, journeys, "Ce que l'agent de code reçoit" sheet | `design` | `FinDesign*`, `FinMarieEcrans` |
| 8 · Mockups | Screen-by-screen workshop (Agent, Retouch, Feedback), phone and desktop, local agent (`koklo design push` and `pull`), Koklo's check, validation by Marie | `mockups` | `FinMaquettes*`, `FinMarieEcran*` |

## v0.4.0 · Build and deliver

| Sprint | Content | Modules | Reference screens |
| --- | --- | --- | --- |
| 9 · Tickets and Agents | Breaking a signed version down, sprints, ticket linked to its screen and scenarios, session and pull request, drift from the mockup is blocking, comparison; Agents app (connect, authorize, permissions, pause, what they did) | `tickets`, `agents` | `FinTickets*`, `FinMarieAvancement*`, `FinAgents*` |
| 10 · Acceptance | Campaign by groups, automated scenarios and Marie's tests, defects and change requests, acceptance report signed by Marie | `acceptance` | `FinRecette*`, `FinMarieEssai*`, `FinMariePV*` |
| 11 · Delivery and return | Deployment tracking through GitHub, going live, readable failure, history, wiring; Activity log; back to the desktop and next version; "Votre site" for Marie | `delivery`, `journal` | `FinLivraison*`, `FinMarieSite*`, `FinJournal*`, `FinRetour*`, `FinMarieRetour*` |

When v0.4.0 ships, Koklo's own tracking moves into Koklo: this folder is frozen and points to the Tickets app.

## v0.5.0 · Open to contributors

| Sprint | Content | Modules | Reference screens |
| --- | --- | --- | --- |
| 12 · Settings | You (account, notifications, appearance, language and region: language, time zone, formats), Organization (general and brand, connections, MCP, security), System; wallpaper; Marie's view | `settings` | `FinReglages*`, `FinMarieReglages*`, `FinBureauFondImage` |
| 13 · Other deliverables | Shared deliverable engine (sections, groups, table, sheet, YAML), then Data, Technical, Security, Quality; summaries for Marie | `data`, `technical`, `security`, `quality` | `FinDonnees*`, `FinTechnique*`, `FinSecurite*`, `FinQualite*`, `FinLivrablesSombre`, `FinMarieTechnique`, `FinMarieDonnees` |
| 14 · Catalog and opening | App catalog, `koklo-app.json` standard, `@koklo/app-sdk` and `npm create koklo-app`, isolated frame, `google-analytics` connector and Analytics app, `mcp-remote` connector, hardening of the hosted offer (RLS, per-organization limits) | `catalog`, connectors | `FinCatalogue*`, `FinAnalytics*`, `FinBureauAnalytics` |

The projects' Architecture deliverable has no board in the final mockups: it stays dismissable and will join the
shared deliverable engine once its board exists.

## Spaces on screen

The spaces model is set up in sprint 0 (ADR 0006) and stays invisible as long as a person has a single space. Before
showing it, two screens must be designed: the space switcher and space management (create from a template, lead,
enabled apps, members, teams). They join sprint 12 with Settings, or earlier if an organization needs a third space.

## Outside these versions

Full Project info, Estimates, Time tracking and Client reviews: to be designed before entering a sprint.

Cross-cutting topics deliberately left out of the foundation, to schedule when needed:

- **More interface languages** (Spanish, Portuguese, a right-to-left language): one catalog per module, no code
  change (ADR 0007).
- **Feature flags** to try an app with a few organizations: environment variables are enough until the hosted offer
  has several customers.
- **Notification preferences per channel** (in Koklo, email, later Slack) and quiet hours in the person's time zone:
  with Settings in sprint 12.
- **Product analytics**, opt-in only and self-hostable: after v0.5.0.
- **Offline editing**: not planned; Koklo keeps unsaved input and reconnects (KO-028).
- **Public API stability** for community apps (versioned operations, deprecation policy): with the catalog in sprint
  14.
- **CodeQL and SonarCloud** when the repository goes public: free for public repositories only. Until then, KO-029
  runs gitleaks, OSV-Scanner, Semgrep CE, Trivy and coverage thresholds in CI.
