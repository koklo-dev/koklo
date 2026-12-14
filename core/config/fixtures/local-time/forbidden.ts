// Every line below must fail the lint (KO-023): 10 diagnostics.
export const a = new Date().toLocaleString();
export const b = (1234).toLocaleString("fr-FR");
export const c = new Date().toLocaleDateString("fr", { month: "long" });
export const d = new Date().getHours();
const e = new Date();
e.setDate(e.getDate() + 1);
e.setUTCHours(0, 0, 0, 0);
export const f = new Date(2026, 1, 17);
export const g = new Date(2026, 1);
export const h = e.getTimezoneOffset();
