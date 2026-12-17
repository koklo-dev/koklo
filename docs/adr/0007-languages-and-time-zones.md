# 0007 — Languages, formats and time zones from the foundation

- **Status**: proposed on 2026-12-14
- **Builds on**: [0004](0004-modules-and-kit.md) (modules and Kit), [0005](0005-one-operation-three-doors.md)
  (one operation, three doors), [0006](0006-spaces-and-teams.md) (spaces)

## Context
Koklo is used by agencies and their clients, who do not always share a language or a time zone: an agency in Lomé
working for a salon in Lyon, a developer in Montréal, a client who reads English. The first roadmap only routed UI
texts through message catalogs (KO-013). It did not say where a person's language and time zone live, how dates and
amounts are shown, or in which language the activity log, notifications and emails are written. Retrofitting this
after twenty modules would mean touching every screen, every stored sentence and every scheduled job, so it belongs in
the foundation.

## Decision
- **Three distinct languages**, never mixed:
  1. the **interface language**, chosen by each person (French and English at v0.1.0);
  2. the **content language** of a project, set when the project is created (default: the organization's language).
     Koklo writes the spec, proposals and summaries in it, whatever the reader's interface language;
  3. the **repository language**: English (code, prompts, commits, docs), see `CONTRIBUTING.md`.
- **Locale** is a BCP 47 tag (`fr-FR`, `en-GB`, `fr-TG`). The interface language is its language part; the region
  drives formats (dates, numbers, currency, first day of the week). A person can override the format region
  ("Langue : English, formats : France").
- **Time zone** is an IANA identifier (`Africa/Lome`, `Europe/Paris`), validated against
  `Intl.DateTimeFormat` (any name of a zone is accepted, `Asia/Calcutta` as well as `Asia/Kolkata`, and the canonical
  one is stored). A person's `timeZoneAutomatic` switch (true when absent) says whether it follows the browser. Every person has one; the organization has a default one used for
  organization-wide deadlines and for people who have not chosen.
- **Resolution order**, the same for the three doors: the person's setting, then the organization's default, then the
  request (`Accept-Language` negotiated with `@formatjs/intl-localematcher`, the browser's time zone sent by the
  screen), then `en` and `UTC`. A person whose time zone is automatic gets the request's zone first and her saved one
  only where no request tells (emails, jobs); with automatic off her chosen zone wins over the browser's.
- **Onboarding asks, pre-filled**: detection is never saved silently. Every first arrival (the agency owner's
  onboarding, a member accepting an invitation, a client entering her code) shows one "Langue et heure" step, already
  filled from the browser: interface language, time zone (automatic by default, or searched by city, country or
  offset) and format region (team only). One click confirms it. The organization step adds the default language of
  projects. Everything can be changed later in Settings › Language and region (My account for clients). The step
  never blocks: if the person leaves, the detected values apply until they confirm.
- **Storage**: instants are `timestamptz` in UTC (already the case). A calendar date without a time (a deadline, a
  sprint day) is a `date` plus the time zone it belongs to, never a midnight timestamp. Money is an integer in minor
  units plus an ISO 4217 currency code.
- **Stored texts are messages, not sentences**: the activity log, notifications and anything shown later store a
  message key and its parameters (`{ key: "idea.log.published", params: { version: "0.1.0" } }`) and are rendered in
  the reader's language and time zone when read. Emails are rendered at sending time in the recipient's language and
  time zone.
- **Libraries**, chosen for the long term:
  - **Paraglide JS** (`@inlang/paraglide-js`, 3.x) compiles catalogs into typed, tree-shaken functions that work in
    the browser, the API, the worker and email templates alike. Catalogs are JSON files with **ICU MessageFormat 1**
    syntax (plugin `@inlang/plugin-icu1`) for plurals and selects: a standard format every translation tool (Weblate,
    Crowdin) reads, so leaving Paraglide one day would not mean rewriting messages.
  - **`Intl`** (built in) for every format: `DateTimeFormat` with `timeZone`, `NumberFormat` (currency, units,
    compact), `RelativeTimeFormat`, `ListFormat`, `PluralRules`. No date-formatting library.
  - **Temporal** for calendar arithmetic and time-zone conversions (sprint days, "tomorrow at 9:00 for Marie"),
    through `temporal-polyfill` until every target runtime ships it natively; then the polyfill is removed. No
    `Date` arithmetic in modules.
- **Layout is direction-agnostic**: components use CSS logical properties (`margin-inline-start`, not `margin-left`)
  and the shell sets `lang` and `dir` on the document, so a right-to-left language can be added without redoing
  `@koklo/ui`.
- **The Kit carries it**: the operation context exposes `ctx.locale`, `ctx.timeZone` and `ctx.t` (translation in the
  actor's language); `ctx.format` gives the shared formatters. Agents connected over MCP get the same, from their
  person.

## Consequences
- Sprint 0 gains tickets for preferences (KO-022), formats and time (KO-023) and stored messages (KO-024); KO-013
  is extended to plurals and server-side rendering.
- The Settings mockups already have "Langue et clavier" (team) and "Langue" (client); they must add the time zone,
  the format region and, for the organization, the default language and time zone (done on 2026-12-14). Onboarding
  gains a "Langue et heure" step (`FinMiseEnRouteLangue`, `FinMiseEnRouteFuseau`, `FinInvitationLangue`,
  `FinMarieLangue`) and the organization step a "Langue des projets" field (`FinMiseEnRouteOrganisation`); built in
  KO-110.
- Adding a language is a contribution of one catalog per module; the parity test (KO-013) lists the missing keys.
- The Koklo agent's prompts stay in English; the agent answers in the person's interface language and writes project
  content in the project's content language.

## Alternatives considered
- **i18next / react-i18next**: the most widespread, but runtime lookups by string key, no type safety on keys or
  parameters without extra tooling, and a larger client bundle.
- **Lingui**: good ICU support and extraction from source, but message ids come from source text, which clashes with
  our rule that French is the reference language and English the repository language.
- **date-fns / Day.js with time-zone plugins**: redundant with `Intl` and Temporal, and they keep `Date`'s pitfalls.
