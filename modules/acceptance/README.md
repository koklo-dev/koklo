# Acceptance

The `acceptance` module of Koklo (sprint 10, KO-1001 onwards): a version that is built is tried before it goes live,
in its own app next to the Tickets it comes from, and the client says yes on a precise commit. Acceptance is work
tracking, in the module's tables (`acceptance_*`), never in the spec: a campaign names the signed version and the
spec's ids (`F-016`, its criteria).

The Acceptance app ("Recette · Essayer la version avant la mise en ligne", green with the rocket) follows the version
the desktop follows when it is being built or in acceptance, else the lowest version in acceptance or construction,
else the lowest signed one. Its sidebar holds `Campagne R-1` with `Vue d’ensemble` and one line per group of the signed
version with its checks passed out of all (`39 sur 40`), then `Pour finir`: `Retours` with those open, `Notes de
version`, `Procès-verbal` with `pas prêt`, `prêt` or `signé` (boards `FinRecette`, `FinRecettePret`). Before a campaign
exists it holds only `Campagne proposée`. The window opens on the campaign once one is open, else on the proposal; while
a ticket of the version is still open it says `La recette commence quand la version est construite.` and opens the
Tickets; before any version is signed it opens Versions. It opens from the dock, from Koklo, from search ⌘K and from a
link (`/p/$projectId/acceptance/campaign`).

`acceptance.overview` (`acceptance.read`) gives it all in one read, shared by the sidebar, the pages and the desktop's
card (one query key); the module emits one `acceptance.changed` per write.

Who does what: `acceptance.read` and `acceptance.comment` for the agency's roles; `acceptance.manage` (open the
campaign, record results, classify, edit the notes, send the report) for the Owner, the Admin and the Developer, not the
Designer; `acceptance.clientRead`, `acceptance.clientTry` and `acceptance.sign` for the client only (`clientOnly`). A
preview module, off unless `KOKLO_PREVIEW_MODULES` lists it (with `versions` and `tickets`, which it requires).
