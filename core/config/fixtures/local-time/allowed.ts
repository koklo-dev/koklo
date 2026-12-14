// None of these depends on the runtime's locale or time zone (KO-023).
export const upper = "abc".toLocaleUpperCase("fr");
export const epoch = new Date("2026-01-01T00:00:00Z").getTime();
export const now = new Date(Date.now());
export const year = now.getUTCFullYear();
export const expiresAt = new Date(now.getTime() + 60_000);
export const formatted = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris" }).format(now);
