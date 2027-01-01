import { describe, expect, it } from "vitest";
import {
  SALON_CHOICES,
  SALON_ENVIRONMENTS,
  SALON_OPEN_SMS,
  SALON_REQUIREMENT_GROUPS,
  SALON_REQUIREMENTS,
  SALON_STACK_GROUPS,
} from "../src/demo/salon.ts";
import { nextRequirementId, secretNameIssue } from "../src/domain/technical.ts";
import { world } from "./context.ts";

/** The salon's technique in the in-memory spec: the groups file, 8 choices, 6 requirements and 3 environments. */
function salon(options: { smsOpen?: boolean; permissions?: readonly string[] } = {}) {
  const w = world(options.permissions);
  w.add("technical.group", {
    stack: SALON_STACK_GROUPS.map((group) => ({ ...group })),
    requirements: SALON_REQUIREMENT_GROUPS.map((group) => ({ ...group })),
  });
  for (const choice of SALON_CHOICES) {
    w.add(
      "technical.choice",
      options.smsOpen && choice.id === "sms"
        ? { ...SALON_OPEN_SMS, options: [...SALON_OPEN_SMS.options] }
        : { ...choice },
    );
  }
  for (const requirement of SALON_REQUIREMENTS) w.add("technical.requirement", { ...requirement });
  for (const environment of SALON_ENVIRONMENTS) {
    w.add("technical.environment", { ...environment, secrets: [...environment.secrets] });
  }
  return w;
}

describe("the Technical deliverable's operations (KO-1308)", () => {
  it("counts its sections as the boards do: Stack 8 in 4 groups, Exigences 6 in 3, Environnements 3", async () => {
    const overview = await salon().call("overview");
    expect(
      overview.sections.map((section: { id: string; items: number; groups: number }) => [
        section.id,
        section.items,
        section.groups,
      ]),
    ).toEqual([
      ["stack", 8, 4],
      ["requirements", 6, 3],
      ["environments", 3, 0],
      ["summary", 0, 0],
    ]);
    expect(overview.measures).toEqual([
      { unit: "choice", count: 8 },
      { unit: "requirement", count: 6 },
      { unit: "environment", count: 3 },
    ]);
  });

  it("lists the stack by role with its choice and why, an open choice `À trancher`", async () => {
    const w = salon({ smsOpen: true });
    const groups = await w.call("groups", { section: "stack" });
    expect(
      groups.groups.map((group: { title: string; description: string; count: number }) => [
        group.title,
        group.description,
        group.count,
      ]),
    ).toEqual([
      ["Interface", "Ce que voient les clientes et le salon", 2],
      ["Serveur", "L’API et les tâches de fond", 2],
      ["Données", "Où tout est rangé", 1],
      ["Services externes", "Ce que le site utilise ailleurs", 3],
    ]);
    const external = await w.call("items", { section: "stack", group: "externes" });
    expect(
      external.items.map((item: { title: string; summary: string; cells: string[] }) => [
        item.title,
        ...item.cells,
        item.summary,
      ]),
    ).toEqual([
      ["Hébergement", "VPS + Dokploy", "Le VPS de l’agence, déploiement par tag"],
      ["Paiement", "Stripe", "Aucune carte chez nous"],
      ["SMS", "technical.cell.open", "Le prix et la délivrabilité en France décideront"],
    ]);
    const sms = await w.call("item", { section: "stack", id: "sms" });
    expect(sms.sheet.rows).toEqual([
      { label: "technical.sheet.group", value: "Services externes" },
      { label: "technical.sheet.choice", value: "technical.cell.open" },
      { label: "technical.sheet.why", value: "Le prix et la délivrabilité en France décideront" },
      { label: "technical.sheet.options", value: "Brevo, Twilio" },
    ]);
  });

  it("settles an open choice, and refuses a settled one that names no choice", async () => {
    const w = salon({ smsOpen: true });
    const sms = await w.call("item", { section: "stack", id: "sms" });
    const { item } = await w.call("updateItem", {
      section: "stack",
      id: "sms",
      baseVersion: sms.item.version,
      data: { status: "chosen", choice: "Brevo", options: [] },
    });
    expect(item.summary).toBe("Le prix et la délivrabilité en France décideront");
    expect(w.rows.find((row) => row.key === "sms")?.data).toMatchObject({
      status: "chosen",
      choice: "Brevo",
    });
    await expect(
      w.call("createItem", {
        section: "stack",
        group: "serveur",
        data: { role: "Cache", status: "chosen" },
      }),
    ).rejects.toMatchObject({ messageKey: "kit.error.invalidInput" });
    // A role written without a choice is open; its key is the role's words.
    const { item: cache } = await w.call("createItem", {
      section: "stack",
      group: "serveur",
      data: { role: "Cache des créneaux" },
    });
    expect([cache.id, cache.title]).toEqual(["cache_des_creneaux", "Cache des créneaux"]);
    expect(w.rows.find((row) => row.key === "cache_des_creneaux")?.data.status).toBe("open");
  });

  it("numbers a new requirement after the last one, and shows its category and target", async () => {
    const w = salon();
    const { item } = await w.call("createItem", {
      section: "requirements",
      group: "performance",
      data: { title: "La page des prestations s’affiche vite", target: "Moins de 1 s" },
    });
    expect(item.id).toBe("NFR-007");
    const page = await w.call("items", { section: "requirements", group: "disponibilite" });
    expect(
      page.items.map((row: { id: string; title: string; cells: string[] }) => [
        row.id,
        row.title,
        ...row.cells,
      ]),
    ).toEqual([
      ["NFR-003", "Le site est en ligne", "99,5 % par mois"],
      ["NFR-004", "Les données sont sauvegardées", "Chaque nuit, 30 jours"],
    ]);
    const sheet = await w.call("item", { section: "requirements", id: "NFR-007" });
    expect(sheet.sheet.rows).toEqual([
      { label: "technical.sheet.category", value: "Performance" },
      { label: "technical.sheet.target", value: "Moins de 1 s" },
    ]);
    expect(nextRequirementId(["NFR-002", "NFR-010", "autre"])).toBe("NFR-011");
    expect(nextRequirementId([])).toBe("NFR-001");
  });

  it("lists the environments flat with their address and deployment, secrets named on the sheet", async () => {
    const w = salon();
    const page = await w.call("items", { section: "environments" });
    expect(
      page.items.map((row: { title: string; cells: string[] }) => [row.title, ...row.cells]),
    ).toEqual([
      ["Développement", "localhost:5173", "Sur le poste, non suivi"],
      ["Production", "reserver.salon-lumiere.fr", "Au tag vX.Y.Z, après la recette signée"],
      ["Recette", "recette.salon-lumiere.fr", "À chaque fusion sur develop"],
    ]);
    const recette = await w.call("item", { section: "environments", id: "recette" });
    expect(recette.sheet.rows).toEqual([
      { label: "technical.sheet.address", value: "recette.salon-lumiere.fr" },
      { label: "technical.sheet.deployment", value: "À chaque fusion sur develop" },
      { label: "technical.sheet.dataSet", value: "Jeu « Salon de démo »" },
      { label: "technical.sheet.secrets", value: "STRIPE_KEY, BREVO_KEY, DATABASE_URL" },
      { label: "technical.sheet.notes", value: "STRIPE_KEY en mode test" },
    ]);
    const dev = await w.call("item", { section: "environments", id: "dev" });
    expect(dev.sheet.rows[3]).toEqual({
      label: "technical.sheet.secrets",
      value: "technical.sheet.noSecret",
    });
  });

  it("refuses a secret that is not a variable's name, by its position and never repeating it", async () => {
    const w = salon();
    const prod = await w.call("item", { section: "environments", id: "prod" });
    const pasted = ["sk", "live", "4eC39HqLyjWDarjtT1zdp7dc"].join("_");
    const refusal = w.call("updateItem", {
      section: "environments",
      id: "prod",
      baseVersion: prod.item.version,
      data: { secrets: ["STRIPE_KEY", pasted] },
    });
    await expect(refusal).rejects.toMatchObject({
      messageKey: "technical.error.secretName",
      params: { index: 2 },
    });
    await expect(refusal).rejects.not.toThrow(pasted);
    expect(w.writes).toEqual([]);
    expect(secretNameIssue(["DATABASE_URL", "BREVO_KEY"])).toBeNull();
    expect(secretNameIssue(["database_url"])).toBe(1);
    expect(w.ctx.t({ key: "technical.error.secretName", params: { index: 2 } })).toBe(
      "Le secret 2 n’est pas un nom de variable : écrivez son nom en majuscules (STRIPE_SECRET_KEY), jamais sa valeur.",
    );
  });
});
