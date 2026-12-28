# Privacy notice and legal notice

Every Koklo serves two public pages, in French and in English, at stable addresses:

| Address | Page |
| --- | --- |
| `/privacy` | Privacy notice: what Koklo stores about a person, why, who sees it, how long it is kept, the person's rights |
| `/legal` | Legal notice: who publishes this Koklo, who hosts it, the software and its licence |

Both read the browser's language and take `?lang=fr` or `?lang=en` to switch. They need no sign-in. Where they are linked:

- the footer of the team's sign-in screens links the privacy notice (the boards of these screens show three links, so the
  legal notice is one click further, in the navigation of the privacy page);
- the footer of the client's screens (her invitation, language step, arrival) links both, and no technical link; her
  code screen is a board without a footer, so it links neither;
- the account menu of the team and of the client links both.

The links carry `?lang=` with the language the person reads Koklo in, and the pages follow the theme chosen on the
sign-in screens (the system's otherwise).

## The text is Koklo's, the facts are the operator's

The sentences describe what the software really stores: accounts and email addresses, sign-in links and sessions, roles
and invitations, what people write in projects (idea pages, clients' comments and the team's replies, signed with a
name), conversations with Koklo, the activity log, monthly AI usage, and the emails sent. They say that AI calls go to the
provider the organization chose, with the organization's own key, that Koklo sets only the session cookie it needs, and that
there is no advertising, no tracking and no sale of data. What the retention job deletes (`core/db/src/retention.ts`) and
what the export and erasure operations do (`apps/api/src/privacy/`) are said as they are. The software is described in
`LICENSING.md` (Business Source License 1.1).

The reason given when a deliverable is set aside for a version ("Not for this version") is project content, like the
spec itself: after its author's erasure it stays in the project, no longer attributed to them.

Koklo's authors cannot know who runs a given copy, where it is hosted or on which legal basis, so those facts are **not
invented**, and they are not in the code either: a release never waits for them, and a public repository holds nobody's
address. The operator sets them on the API server, as one JSON object in the environment variable `KOKLO_OPERATOR`:

```sh
KOKLO_OPERATOR='{"name":"…","legalForm":"…","address":"…","contactEmail":"…","hostName":"…","hostRegion":"…"}'
```

The API reads it at start (`parseOperator` in `core/platform/src/legal-operator.ts`) and refuses to start on a field
name it does not know, so a typo never goes unnoticed; the pages read it from `GET /api/legal/operator`. Every field is
optional:

| Field | Used for |
| --- | --- |
| `name`, `legalForm`, `registration`, `address`, `contactEmail`, `publicationDirector` | The publisher, in both pages |
| `hostName`, `hostAddress`, `hostRegion` | The host and where the data sits |
| `dataProtectionContact`, `supervisoryAuthority` | Whom to write to, and the authority people can complain to |
| `legalBasis` | The legal basis of each purpose, in the operator's words |
| `backupRetention` | How long database backups are kept |
| `lastUpdated` | Date of the operator's last review, printed under "Changes to this notice" |

A field left at `null` shows on the page as a visible placeholder in square brackets, in the language of the page
("[to fill in: operator name]", "[à compléter : nom de l’exploitant]"), and the page says at the top that it is not finished. Nothing
else is needed: setting the fields and restarting the API removes the banner, without a new build. The Koklo operated by the project's authors must
fill them before the first production deployment (see [`releases/README.md`](releases/README.md)); whoever else runs
Koklo does the same.

The operator is also responsible for the content: the template is not legal advice, and a law of the operator's country may ask
for more (a data protection officer, a register, a cookie banner if cookies other than the session's are added). Review both
pages when the product changes what it stores (a new module with a `privacy` handler, a new AI provider, analytics).

## Where the texts are

- Page structure: `apps/web/src/legal/content.ts` (sections made of message keys).
- Texts: `web.legal.*` in `apps/web/src/messages/fr.json` and `en.json` (a test checks both languages hold every key the pages use,
  and that none is left unused).
- Screens and routes: `apps/web/src/legal/legal-page.tsx`, `main.tsx`.
- Tests: `apps/web/src/legal/legal-page.test.tsx` (structure, placeholders, filled facts) and `e2e/tests/legal-pages.spec.ts`
  (production build: both languages, light and dark, a phone, axe, the links of the sign-in footer).
