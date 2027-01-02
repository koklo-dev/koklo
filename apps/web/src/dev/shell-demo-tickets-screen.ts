/**
 * TK-112 of boards FinTicketsEcart and FinTicketsComparer (KO-908): `Choisir son créneau`, Karim's with his agent, its
 * pull request #44 blocked by the screen check, the `Continuer` button 6 px lower than on the mockup Marie validated.
 * The mockup is drawn in the board's own pixels (its frame 515 px wide), scaled to the desktop's 1280 px; the capture
 * is the same page with the button moved, rendered once at the frame's size (`shell-demo-tickets-s04-built.png`, made
 * by `slotsPage(274)`).
 */
const DESKTOP = 1280;
const FRAME = 515;
const K = DESKTOP / FRAME;
const px = (value: number) => `${(value * K).toFixed(2)}px`;

const DAYS = ["Lun 19", "Mar 20", "Mer 21", "Jeu 22", "Ven 23"];
const HOURS = ["9:00", "10:30", "14:00", "16:30"];
const COLUMNS = [22, 118, 214, 310, 405];
const ROWS = [118, 152, 186, 220];

const at = (left: number, top: number, width: number, height: number) =>
  `position:absolute;left:${px(left)};top:${px(top)};width:${px(width)};height:${px(height)}`;

/** S-04 on the desktop, its `Continuer` button `ctaTop` board pixels from the frame's top (268 on the mockup). */
export function slotsPage(ctaTop: number): string {
  const text = (size: number, weight: number, color: string) =>
    `font-size:${px(size)};font-weight:${weight};color:${color};line-height:1.2`;
  const slots = COLUMNS.flatMap((left, column) =>
    ROWS.map((top, row) => {
      const chosen = column === 1 && row === 2;
      return `<span data-k="slot-${column}-${row}" style="${at(left, top, 88, 28)};display:flex;align-items:center;justify-content:center;border-radius:${px(6)};background:${chosen ? "#16141f" : "#f1f0f5"};${text(13, chosen ? 600 : 400, chosen ? "#ffffff" : "#16141f")}">${HOURS[row]}</span>`;
    }),
  );
  const days = COLUMNS.map(
    (left, column) =>
      `<span style="${at(left, 95, 88, 14)};${text(12, 600, "#16141f")}">${DAYS[column]}</span>`,
  );
  return [
    '<!doctype html><html><head><meta charset="utf-8"></head>',
    "<body style=\"margin:0;background:#ffffff;font-family:'Instrument Sans',system-ui,sans-serif\">",
    '<main data-k="page" style="position:relative;height:100vh">',
    `<h1 data-k="title" style="margin:0;${at(22, 23, 400, 24)};${text(18, 600, "#16141f")}">Choisissez votre créneau</h1>`,
    `<p data-k="summary" style="margin:0;${at(22, 60, 400, 16)};${text(13, 400, "#6b6880")}">Coupe femme · 45 min · avec Inès</p>`,
    ...days,
    ...slots,
    `<button data-k="cta" style="${at(386, ctaTop, 107, 40)};border:0;padding:0;border-radius:${px(20)};background:#16141f;font-family:inherit;${text(14, 600, "#ffffff")}">Continuer</button>`,
    "</main></body></html>",
  ].join("");
}

/** The page's height the screen was pushed at: the frame's 330 px high at the board's scale. */
const BUILT_HEIGHT = 820;

/** `tickets.ticket` of TK-112: `En cours`, Karim's with Claude Code, screen S-04 validated and pushed. */
export const TICKET_112 = {
  version: { number: "0.1.0", state: "construction" },
  ticket: {
    key: "TK-112",
    number: 112,
    title: "Choisir son créneau",
    state: "in_progress",
    sprint: 2,
    blockedReason: null,
    assignee: { id: "karim", name: "Karim Haidara" },
    agent: { client: "claude-code" },
  },
  features: [
    {
      id: "F-004",
      title: "Voir les créneaux libres",
      group: { id: "reservation", title: "Réservation d’un créneau" },
      criteria: 3,
      scenario: "@TS-004",
    },
  ],
  criteria: 3,
  driftLimit: 4,
  screen: {
    id: "S-04",
    title: "Choix du créneau",
    mockup: { support: "desktop", width: DESKTOP, html: slotsPage(268) },
    validated: {
      by: "Marie Lefèvre",
      at: "2027-02-08T10:00:00.000Z",
      supports: ["desktop", "phone"],
    },
    pushed: true,
  },
  canManage: true,
};

/** `tickets.pullRequest` of TK-112 (board FinTicketsEcart): #44, blocked by the screen, the review after the fix. */
export const PULL_REQUEST_112 = {
  key: "TK-112",
  conventions: { branch: "tk-112-choisir-son-creneau", titleSuffix: "(TK-112)" },
  pullRequest: {
    repository: "atelier-lumiere/portail-reservation",
    number: 44,
    title: "Choisir son créneau (TK-112)",
    url: "https://github.com/atelier-lumiere/portail-reservation/pull/44",
    headBranch: "tk-112-creneau",
    base: "develop",
    state: "open",
    openedAt: "2027-02-19T11:20:00.000Z",
    mergedAt: null,
    openedBy: { kind: "agent", name: "Karim Haidara", login: "karim-h" },
    checks: [
      ["tests", "passed", "36 sur 36 passent"],
      ["scenarios", "passed", "8 sur 8 : @TS-004, @TS-005, @TS-006"],
      ["screen", "failed", "S-04 · le bouton « Continuer » est 6 px trop bas, seuil 4 px"],
      ["version", "passed", "Le ticket fait partie de spec-v0.1.0"],
      ["review", "pending", "Après la correction"],
    ].map(([id, state, detail]) => ({ id, state, detail })),
    blocking: true,
    checkedAt: "2027-02-19T11:32:00.000Z",
  },
};

/** `tickets.screenCheck` of TK-112 (board FinTicketsComparer): the desktop pushed, the phone not yet. */
export const screenCheck112 = (builtCapture: string) => ({
  key: "TK-112",
  title: "Choisir son créneau",
  sprint: 2,
  screen: {
    id: "S-04",
    title: "Choix du créneau",
    limit: 4,
    validated: {
      by: "Marie Lefèvre",
      at: "2027-02-08T10:00:00.000Z",
      supports: ["desktop", "phone"],
    },
  },
  pullRequest: { number: 44 },
  check: {
    state: "failed",
    detail: "S-04 · le bouton « Continuer » est 6 px trop bas, seuil 4 px",
  },
  supports: [
    {
      support: "desktop",
      mockup: { html: slotsPage(268), width: DESKTOP },
      built: {
        width: DESKTOP,
        height: BUILT_HEIGHT,
        passed: false,
        drift: 6,
        headSha: null,
        pushedAt: "2027-02-19T11:31:00.000Z",
        stale: false,
        drifts: [
          {
            key: "cta",
            pixels: 6,
            kind: "down",
            box: { x: 386 * K, y: 274 * K, width: 107 * K, height: 40 * K },
          },
        ],
        missing: [],
        capture: builtCapture,
        banner: {
          title: "Le bouton « Continuer » est 6 px plus bas que sur l’écran validé",
          lead: "Le seuil est de 4 px. Un écart voulu passe par Maquettes, puis par la validation de Marie.",
        },
        fixRequested: false,
      },
    },
    { support: "phone", mockup: { html: slotsPage(268), width: 390 }, built: null },
  ],
  canManage: true,
});
