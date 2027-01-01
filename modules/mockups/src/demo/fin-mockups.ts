/**
 * Board FinMaquettes' S-05 "Vos coordonnées", drawn by Claude Code on Léa's machine (KO-802): the documents a local agent
 * pushes for the phone (390 px) and the desktop (1440 px, the supports' widths), written as the boards draw them with
 * the salon's charte (Fraunces and Inter, Prune, Crème, Encre). The dev shell's demo and the seed store them, so the
 * canvas, the coding agent and the guide's example read the same documents. Sizes are the boards' proportions at the
 * support's width: the board draws the phone's page 252 px wide and the desktop's 598 px wide.
 */

import { type CheckInput, checkMockup } from "../domain/check.ts";

/** The charte's tokens as CSS variables, and the fonts the frame serves (`docs/guides/mockup-format.md`). */
const TOKENS = `:root {
  --prune: #4a2545;
  --rose-poudre: #f3d9d6;
  --creme: #fbf6f1;
  --or: #c08a3e;
  --encre: #1d1b1f;
  --encre-douce: #6b5f68;
  --trait: #eadfd9;
  --font-titres: "Fraunces", Georgia, serif;
  --font-texte: "Inter", system-ui, sans-serif;
}
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body { background: var(--creme); color: var(--encre); font-family: var(--font-texte); }`;

const FIELDS = [
  { key: "field-name", label: "Prénom et nom", value: "Inès Martin", criterion: "F-007.1" },
  { key: "field-phone", label: "Téléphone", value: "06 12 34 56 78", criterion: "F-007.2" },
  { key: "field-email", label: "E-mail", value: "ines.martin@mail.fr", criterion: "F-007.3" },
] as const;

const fields = (indent: string) =>
  FIELDS.map(
    (
      field,
    ) => `${indent}<div class="field" data-k="${field.key}" data-criterion="${field.criterion}">
${indent}  <span class="label">${field.label}</span>
${indent}  <span class="input">${field.value}</span>
${indent}</div>`,
  ).join("\n");

/** S-05 on the phone: the salon, the step, the three fields, the SMS reminder, the button at the bottom. */
export const S05_PHONE = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=390">
<title>S-05 · Vos coordonnées</title>
<style>
${TOKENS}
.page { display: flex; flex-direction: column; height: 100%; }
.top { display: flex; justify-content: space-between; padding: 25px 28px 0; font-size: 17px; color: var(--encre-douce); }
.brand { font-family: var(--font-titres); font-size: 20px; color: var(--prune); }
.head { padding: 18.5px 28px 0; }
h1 { margin: 0; font-family: var(--font-titres); font-size: 35.5px; font-weight: 400; line-height: 1.15; }
.when { margin-top: 6px; font-size: 18.5px; color: var(--encre-douce); }
form { display: flex; flex-direction: column; gap: 18.5px; padding: 25px 28px 0; }
.field { display: flex; flex-direction: column; gap: 7.5px; }
.label { font-size: 18.5px; font-weight: 600; }
.input { display: flex; align-items: center; height: 62px; padding: 0 18.5px; border-radius: 18.5px; background: #fff; box-shadow: inset 0 0 0 1.5px var(--trait); font-size: 20px; }
.reminder { display: flex; align-items: center; gap: 12.5px; font-size: 18.5px; }
.box { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 7.5px; background: var(--prune); }
.bottom { margin-top: auto; padding: 0 28px 28px; }
.cta { display: flex; align-items: center; justify-content: center; width: 100%; height: 68px; margin-top: 24px; border: 0; border-radius: 21.5px; background: var(--prune); color: #fff; font: 600 21.5px var(--font-texte); }
</style>
</head>
<body>
<main class="page" data-k="page">
  <header class="top">
    <span class="brand" data-k="brand">Salon Lumière</span>
    <span data-k="step">Étape 3 sur 4</span>
  </header>
  <div class="head">
    <h1 data-k="title">Vos coordonnées</h1>
    <p class="when" data-k="booking">Mar. 10 à 10:30 · Coupe femme</p>
  </div>
  <form data-k="form">
${fields("    ")}
    <label class="reminder" data-k="sms-reminder" data-criterion="F-007.4">
      <span class="box"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
      Me rappeler par SMS la veille
    </label>
  </form>
  <div class="bottom">
    <button type="button" class="cta" data-k="cta" data-component="Bouton principal" data-goto="S-06">Continuer vers le paiement</button>
  </div>
</main>
</body>
</html>
`;

/** S-05 on the desktop: the step, the title and the three fields in one column, the button under them. */
export const S05_DESKTOP = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1440">
<title>S-05 · Vos coordonnées</title>
<style>
${TOKENS}
.page { display: flex; justify-content: center; padding: 53px 63px; }
.column { display: flex; flex-direction: column; gap: 24px; width: 722px; }
.step { font-size: 26.5px; color: var(--encre-douce); }
h1 { margin: 0; font-family: var(--font-titres); font-size: 58px; font-weight: 400; line-height: 1.15; }
.field { display: flex; flex-direction: column; gap: 12px; }
.label { font-size: 29px; font-weight: 600; }
.input { display: flex; align-items: center; height: 96px; padding: 0 29px; border-radius: 29px; background: #fff; box-shadow: inset 0 0 0 2.5px var(--trait); font-size: 31px; }
.cta { display: flex; align-items: center; justify-content: center; width: 100%; height: 106px; margin-top: 14px; border: 0; border-radius: 34px; background: var(--prune); color: #fff; font: 600 34px var(--font-texte); }
</style>
</head>
<body>
<main class="page" data-k="page">
  <form class="column" data-k="form">
    <span class="step" data-k="step">Étape 3 sur 4</span>
    <h1 data-k="title">Vos coordonnées</h1>
${fields("    ")}
    <button type="button" class="cta" data-k="cta" data-component="Bouton principal" data-goto="S-06">Continuer vers le paiement</button>
  </form>
</main>
</body>
</html>
`;

/**
 * What Koklo checks S-05 against (KO-803): the salon's charte (board FinDesign: Prune, Rose poudré, Crème, Or, Encre;
 * Fraunces on Georgia, Inter on system-ui), F-007 and its 4 criteria, no exact texts said, and the one state to code,
 * the message shown when the phone number is badly written, which the agent did not draw.
 */
export const S05_CHECK_INPUT: Omit<CheckInput, "documents"> = {
  charte: {
    colors: ["#4A2545", "#F3D9D6", "#FBF6F1", "#C08A3E", "#1D1B1F"],
    fonts: ["Fraunces", "Inter"],
    fallbacks: ["Georgia", "system-ui"],
  },
  texts: [],
  features: [{ id: "F-007", criteria: 4 }],
  states: ["Message « téléphone mal écrit »"],
};

/** Board FinMaquettes' check of S-05: the charte and F-007's criteria passed, the message not drawn. */
export const S05_CHECK = checkMockup({
  ...S05_CHECK_INPUT,
  documents: { phone: S05_PHONE, desktop: S05_DESKTOP },
});

/**
 * S-05 on the phone with what Koklo warns about (KO-803, no board): the button in a red outside the charte, a title
 * too long for its line and cut, and the SMS reminder without its criterion. The demo `&mockups=faults` shows it.
 */
export const S05_FAULTS_PHONE = S05_PHONE.replace(
  '<h1 data-k="title">Vos coordonnées</h1>',
  '<h1 data-k="title" style="white-space: nowrap; overflow: hidden">Vos coordonnées pour la réservation</h1>',
)
  .replace(".cta { display: flex;", ".cta { outline: 3px solid #e5302a; display: flex;")
  .replace(' data-criterion="F-007.4"', "");

/** Koklo's check of S-05 with its faults, on the phone and the desktop. */
export const S05_FAULTS_CHECK = checkMockup({
  ...S05_CHECK_INPUT,
  documents: { phone: S05_FAULTS_PHONE, desktop: S05_DESKTOP },
});

/** The revision the board shows: version 2, drawn by Claude Code, sent by Léa 4 minutes ago. */
export const S05_MOCKUP = {
  screen: "S-05",
  revision: 2,
  supports: ["phone", "desktop"],
  drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
  address: "reserver.salon-lumiere.fr",
} as const;

/** S-04's days and hours as the boards draw them: Tuesday 10 and 10:30 chosen, 9:45 and 16:15 taken. */
const DAYS = [
  ["lun.", "9"],
  ["mar.", "10"],
  ["mer.", "11"],
  ["jeu.", "12"],
  ["ven.", "13"],
] as const;
const HOURS = ["9:00", "9:45", "10:30", "11:15", "14:00", "14:45", "15:30", "16:15", "17:00"];
const TAKEN = new Set(["9:45", "16:15"]);

const days = (indent: string) =>
  DAYS.map(
    ([day, date]) =>
      `${indent}<button type="button" class="day${date === "10" ? " on" : ""}" data-k="day-${date}"><span class="dow">${day}</span><span class="date">${date}</span></button>`,
  ).join("\n");

const hours = (indent: string) =>
  HOURS.map((hour) => {
    const kind = hour === "10:30" ? " on" : TAKEN.has(hour) ? " taken" : "";
    return `${indent}<button type="button" class="hour${kind}" data-k="hour-${hour.replace(":", "h")}">${hour}</button>`;
  }).join("\n");

/** The slot's buttons, shared by both supports; sizes are set per support. */
const SLOT_STYLES = `.day { display: flex; flex-direction: column; align-items: center; justify-content: center; border: 0; background: #fff; box-shadow: inset 0 0 0 var(--line) var(--trait); color: var(--encre); font-family: var(--font-texte); }
.dow { color: var(--encre-douce); }
.date { font-weight: 700; }
.day.on { background: var(--prune); box-shadow: none; color: #fff; }
.day.on .dow { color: var(--rose-poudre); }
.hour { display: flex; align-items: center; justify-content: center; border: 0; background: #fff; box-shadow: inset 0 0 0 var(--line) var(--trait); color: var(--encre); font-family: var(--font-texte); }
.hour.on { background: var(--prune); box-shadow: none; color: #fff; font-weight: 600; }
.hour.taken { background: transparent; color: #b8adb3; text-decoration: line-through; }`;

/**
 * S-04 "Choix du créneau" on the phone (boards FinMarieEcran and FinMaquettesAvis): the salon and the step, the title and
 * the service, five days, nine hours in three columns, who does it, and "Continuer" at the bottom.
 */
export const S04_PHONE = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=390">
<title>S-04 · Choix du créneau</title>
<style>
${TOKENS}
:root { --line: 1.5px; }
.page { display: flex; flex-direction: column; height: 100%; }
.top { display: flex; justify-content: space-between; padding: 25px 28px 0; font-size: 17px; color: var(--encre-douce); }
.brand { font-family: var(--font-titres); font-size: 20px; color: var(--prune); }
.head { padding: 18.5px 28px 0; }
h1 { margin: 0; font-family: var(--font-titres); font-size: 32px; font-weight: 400; line-height: 1.15; letter-spacing: -0.01em; }
.service { margin: 6px 0 0; font-size: 18.5px; color: var(--encre-douce); }
.days { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; padding: 22px 28px 0; }
.day { height: 75px; gap: 2px; border-radius: 14px; }
.dow { font-size: 15px; }
.date { font-size: 21.5px; }
.hours { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; padding: 22px 28px 0; }
.hour { height: 51px; border-radius: 14px; font-size: 20px; }
.who { display: flex; align-items: center; justify-content: space-between; height: 60px; margin: 23px 28px 0; padding: 0 20px; border-radius: 16px; background: #fff; box-shadow: inset 0 0 0 1.5px var(--trait); font-size: 20px; }
.who .more { font-size: 15px; color: var(--encre-douce); }
.bottom { margin-top: auto; padding: 0 28px 28px; }
.cta { display: flex; align-items: center; justify-content: center; width: 100%; height: 68px; border: 0; border-radius: 21.5px; background: var(--prune); color: #fff; font: 600 21.5px var(--font-texte); }
${SLOT_STYLES}
</style>
</head>
<body>
<main class="page" data-k="page">
  <header class="top">
    <span class="brand" data-k="brand">Salon Lumière</span>
    <span data-k="step">Étape 2 sur 4</span>
  </header>
  <div class="head">
    <h1 data-k="title">Choisissez un créneau</h1>
    <p class="service" data-k="service">Coupe femme · 45 min · 38 €</p>
  </div>
  <div class="days" data-k="days">
${days("    ")}
  </div>
  <div class="hours" data-k="hours">
${hours("    ")}
  </div>
  <div class="who" data-k="who"><span>Avec : la première libre</span><span class="more">▼</span></div>
  <div class="bottom">
    <button type="button" class="cta" data-k="cta" data-component="Bouton principal" data-goto="S-05">Continuer</button>
  </div>
</main>
</body>
</html>
`;

/**
 * S-04 on the desktop (board FinMarieEcran): the salon and the service's card on the left, the step under it; the title,
 * the five days and the nine hours in five columns on the right, who does it and "Continuer" at the bottom.
 */
export const S04_DESKTOP = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1440">
<title>S-04 · Choix du créneau</title>
<style>
${TOKENS}
:root { --line: 2px; }
.page { display: grid; grid-template-columns: 410px 1fr; column-gap: 55px; height: 100%; padding: 56px 64px 52px; }
.side { display: flex; flex-direction: column; }
.brand { font-family: var(--font-titres); font-size: 33.5px; color: var(--prune); }
.card { display: flex; flex-direction: column; justify-content: center; height: 188px; margin-top: 40px; padding: 0 29px; border-radius: 27px; background: var(--rose-poudre); font-size: 29px; line-height: 43.5px; }
.card b { font-weight: 600; }
.card .deposit { color: var(--encre-douce); }
.step { margin-top: 30px; font-size: 26.5px; color: var(--encre-douce); }
.main { display: flex; flex-direction: column; }
h1 { margin: 0; font-family: var(--font-titres); font-size: 58px; font-weight: 400; line-height: 1.15; }
.days { display: grid; grid-template-columns: repeat(5, 1fr); gap: 19px; margin-top: 36px; }
.day { height: 115px; gap: 4px; border-radius: 19px; }
.dow { font-size: 21px; }
.date { font-size: 30px; }
.hours { display: grid; grid-template-columns: repeat(5, 1fr); gap: 23px 19px; margin-top: 32px; }
.hour { height: 79px; border-radius: 19px; font-size: 29px; }
.end { display: flex; align-items: center; justify-content: space-between; margin-top: auto; }
.who { font-size: 26.5px; color: var(--encre-douce); }
.cta { display: flex; align-items: center; justify-content: center; width: 265px; height: 105px; border: 0; border-radius: 32px; background: var(--prune); color: #fff; font: 600 34px var(--font-texte); }
${SLOT_STYLES}
</style>
</head>
<body>
<main class="page" data-k="page">
  <aside class="side">
    <span class="brand" data-k="brand">Salon Lumière</span>
    <div class="card" data-k="service">
      <b>Coupe femme</b>
      <span>45 min · 38 €</span>
      <span class="deposit">Acompte de 10 €</span>
    </div>
    <span class="step" data-k="step">Étape 2 sur 4</span>
  </aside>
  <section class="main">
    <h1 data-k="title">Choisissez un créneau</h1>
    <div class="days" data-k="days">
${days("      ")}
    </div>
    <div class="hours" data-k="hours">
${hours("      ")}
    </div>
    <div class="end">
      <span class="who" data-k="who">Avec : la première libre ▾</span>
      <button type="button" class="cta" data-k="cta" data-component="Bouton principal" data-goto="S-05">Continuer</button>
    </div>
  </section>
</main>
</body>
</html>
`;

/** The revision Marie reads (board FinMarieEcran): version 3 of S-04, sent to her by Léa. */
export const S04_MOCKUP = {
  screen: "S-04",
  revision: 3,
  supports: ["phone", "desktop"],
  drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
  address: "reserver.salon-lumiere.fr",
} as const;

/** Marie's word on S-04's button and Léa's answer (board FinMaquettesAvis, KO-809). */
export const S04_WORD =
  "Pourquoi pas « Choisir ce créneau » sur le bouton ? « Continuer » ne dit pas grand-chose.";
export const S04_ANSWER = "Bonne idée, je le change et je vous renvoie l’écran.";
