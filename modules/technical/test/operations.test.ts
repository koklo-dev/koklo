import { describe, expect, it } from "vitest";
import {
  SALON_API_GROUPS,
  SALON_CHOICES,
  SALON_ENVIRONMENTS,
  SALON_OPEN_SMS,
  SALON_OPERATIONS,
  SALON_REQUIREMENT_GROUPS,
  SALON_REQUIREMENTS,
  SALON_STACK_GROUPS,
  salonOperation,
} from "../src/demo/salon.ts";
import { nextRequirementId, secretNameIssue } from "../src/domain/technical.ts";
import { dataCalls, world } from "./context.ts";

/**
 * The salon's technique in the in-memory spec: the groups file, 8 choices, 8 operations, 6 requirements and 3
 * environments.
 */
function salon(options: { smsOpen?: boolean; permissions?: readonly string[] } = {}) {
  const w = world(options.permissions);
  w.add("technical.group", {
    stack: SALON_STACK_GROUPS.map((group) => ({ ...group })),
    api: SALON_API_GROUPS.map((group) => ({ ...group })),
    requirements: SALON_REQUIREMENT_GROUPS.map((group) => ({ ...group })),
  });
  for (const operation of SALON_OPERATIONS) w.add("technical.operation", salonOperation(operation));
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
  it("counts its sections as the boards do: Stack 8 in 4 groups, API 8 in 4, Exigences 6 in 3, Environnements 3", async () => {
    const overview = await salon().call("overview");
    expect(
      overview.sections.map((section: { id: string; items: number; groups: number }) => [
        section.id,
        section.items,
        section.groups,
      ]),
    ).toEqual([
      ["stack", 8, 4],
      ["api", 8, 4],
      ["requirements", 6, 3],
      ["environments", 3, 0],
      ["summary", 0, 0],
    ]);
    expect(overview.measures).toEqual([
      { unit: "choice", count: 8 },
      { unit: "operation", count: 8 },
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

describe("the API by zone and each operation's contract (KO-1309)", () => {
  it("lists the API's zones and a zone's operations with their call and who (board FinTechniqueApi)", async () => {
    const w = salon();
    const groups = await w.call("groups", { section: "api" });
    expect(
      groups.groups.map((group: { title: string; description: string; count: number }) => [
        group.title,
        group.description,
        group.count,
      ]),
    ).toEqual([
      ["Créneaux", "Voir ce qui est libre", 2],
      ["Rendez-vous", "Après la réservation", 2],
      ["Paiement", "L’acompte", 2],
      ["Salon", "L’espace du salon", 2],
    ]);
    const page = await w.call("items", { section: "api", group: "creneaux" });
    expect(
      page.items.map((row: { id: string; title: string; cells: string[] }) => [
        row.id,
        row.title,
        ...row.cells,
      ]),
    ).toEqual([
      ["cre.list", "Lister les créneaux libres", "GET /creneaux", "Cliente"],
      ["rdv.create", "Réserver un créneau", "POST /rendez-vous", "Cliente"],
    ]);
  });

  it("shows an operation's sheet: zone, call, who, reads or writes, and its fields linked to Data", async () => {
    const w = salon();
    const page = await w.call("item", { section: "api", id: "rdv.create" });
    expect(page.sheet.rows).toEqual([
      { label: "technical.sheet.zone", value: "Créneaux" },
      { label: "technical.sheet.call", value: "POST /rendez-vous" },
      { label: "technical.sheet.who", value: "Cliente" },
      { label: "technical.sheet.access", value: "technical.access.write" },
      { label: "technical.sheet.features", value: "F-005, F-006, F-007" },
    ]);
    expect(page.sheet.table.columns).toEqual([
      "technical.column.field",
      "technical.column.direction",
      "technical.column.data",
      "technical.column.required",
      "technical.column.note",
    ]);
    expect(page.sheet.table.rows[0]).toEqual([
      "creneau_id",
      "technical.direction.input",
      "→ rendez_vous.creneau_id",
      "technical.value.yes",
      "",
    ]);
    expect(page.sheet.table.rows.at(-1)).toEqual([
      "statut",
      "technical.direction.output",
      "→ rendez_vous.statut",
      "technical.value.yes",
      "",
    ]);
  });

  it("keys a new operation by its zone and its call's verb, reading from GET and writing otherwise", async () => {
    const w = salon();
    const { item } = await w.call("createItem", {
      section: "api",
      group: "salon",
      data: { title: "Bloquer un créneau", call: "POST /salon/blocages", who: "Gérante" },
    });
    expect(item.id).toBe("salon.create");
    expect(w.rows.find((row) => row.key === "salon.create")?.data.access).toBe("write");
    const { item: second } = await w.call("createItem", {
      section: "api",
      group: "salon",
      data: { title: "Voir les blocages", call: "GET /salon/blocages", who: "Employée" },
    });
    expect(second.id).toBe("salon.get");
    expect(w.rows.find((row) => row.key === "salon.get")?.data.access).toBe("read");
    await expect(
      w.call("createItem", {
        section: "api",
        group: "salon",
        data: { title: "Mal écrit", call: "FETCH salon", who: "Gérante" },
      }),
    ).rejects.toMatchObject({ messageKey: "kit.error.invalidInput" });
  });

  it("generates rdv.create's contract, creneau_id typed as a uuid from Data", async () => {
    const w = salon();
    Object.assign(w.ctx, { call: dataCalls() });
    const contract = await w.call("contract", { id: "rdv.create" });
    expect(contract).toMatchObject({
      id: "rdv.create",
      name: "rdv_create",
      method: "POST",
      path: "/rendez-vous",
      data: "read",
      missing: [],
      uncalled: false,
    });
    expect(contract.input[0]).toEqual({
      name: "creneau_id",
      field: "rendez_vous.creneau_id",
      zod: "z.uuid()",
      required: true,
      source: "data",
    });
    expect(contract.code).toContain("// généré depuis la fiche\nexport const rdv_create = oc");
    expect(contract.code).toContain('.route({ method: "POST", path: "/rendez-vous" })');
    expect(contract.code).toContain("    creneau_id: z.uuid(),");
    // Optional in Data, optional in the contract.
    expect(contract.code).toContain("    employee_id: z.uuid().optional(),");
    expect(contract.code).toContain("    email: z.string().optional(),");
  });

  it("warns of a field unknown to Data, naming it, and of an operation no feature calls", async () => {
    const w = salon();
    Object.assign(w.ctx, { call: dataCalls() });
    const { item } = await w.call("createItem", {
      section: "api",
      group: "rendez-vous",
      id: "rdv.note",
      data: {
        title: "Noter un rendez-vous",
        call: "POST /rendez-vous/:id/note",
        who: "Cliente",
        input: [
          { name: "id", field: "rendez_vous.id" },
          { name: "note", field: "rendez_vous.note_cliente" },
          { name: "avis", field: "avis.texte" },
        ],
      },
    });
    const contract = await w.call("contract", { id: item.id });
    expect(contract.missing).toEqual(["rendez_vous.note_cliente", "avis.texte"]);
    expect(contract.uncalled).toBe(true);
    expect(contract.path).toBe("/rendez-vous/{id}/note");
    expect(contract.code).toContain(
      "    note: z.unknown(), // rendez_vous.note_cliente absent des Données",
    );
    expect(w.ctx.t("technical.contract.missing", { fields: contract.missing.join(", ") })).toBe(
      "Absent des Données : rendez_vous.note_cliente, avis.texte. Ajoutez ces champs aux Données ou corrigez la fiche.",
    );
  });

  it("checks nothing against Data while it holds no table or cannot be read", async () => {
    const empty = salon();
    Object.assign(empty.ctx, { call: dataCalls([]) });
    const unread = await empty.call("contract", { id: "rdv.create" });
    expect([unread.data, unread.missing]).toEqual(["empty", []]);
    const off = salon();
    const contract = await off.call("contract", { id: "rdv.create" });
    expect([contract.data, contract.missing]).toEqual(["unavailable", []]);
    expect(contract.code).toContain(
      "creneau_id: z.unknown(), // rendez_vous.creneau_id non vérifié",
    );
    await expect(off.call("contract", { id: "rdv.absent" })).rejects.toMatchObject({
      messageKey: "kit.error.notFound",
    });
  });
});

describe("the operations a screen calls (KO-1311)", () => {
  it("gives the operations S-04's features F-004, F-005 and F-006 call, with their call and access", async () => {
    const w = salon();
    const found = await w.call("operationsFor", { features: ["F-004", "F-005", "F-006"] });
    expect(found.operations.map((operation: { id: string }) => operation.id)).toEqual(
      SALON_OPERATIONS.filter((operation) =>
        operation.features.some((feature) => ["F-004", "F-005", "F-006"].includes(feature)),
      )
        .map((operation) => operation.id)
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
    );
    expect(found.operations).toContainEqual({
      id: "rdv.create",
      title: "Réserver un créneau",
      call: "POST /rendez-vous",
      who: "Cliente",
      access: "write",
      features: ["F-005", "F-006"],
    });
    expect((await w.call("operationsFor", { features: [] })).operations).toEqual([]);
    expect((await w.call("operationsFor", { features: ["F-099"] })).operations).toEqual([]);
  });
});
