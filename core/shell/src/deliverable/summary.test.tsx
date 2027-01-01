import type { DeliverableClientSummary, DeliverableSummaryRead } from "@koklo/kit";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type ModuleHost, ModuleHostProvider } from "../module-host.tsx";
import { DeliverableClientScreen, DeliverableClientSection, readClientPlace } from "./client.tsx";
import { DeliverableWindow } from "./deliverable-window.tsx";
import { defineDeliverableView, deliverableTranslate } from "./view.ts";

const openApp = vi.fn();
const openPanel = vi.fn();
vi.mock("../shell-context.tsx", () => ({
  useShell: () => ({ openApp, openPanel, hasApp: () => false }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/**
 * KO-1307: the summary the client reads, as the team sees it in the deliverable's window (the `summary` section, drawn
 * by the window), written by Koklo once the deliverable is frozen, and as the client reads it in her `Votre projet`.
 */

const PROJECT = "11111111-2222-4333-8444-555555555555";

const t = deliverableTranslate(
  Object.fromEntries(
    Object.entries({
      "data.app.title": "Données",
      "data.section.tables": "Tables",
      "data.section.summary": "Résumé pour le client",
      "data.lead.summary": "Écrit par Koklo, sans jargon.",
      "data.client.title": "Vos données",
      "data.client.group": "Comment l’agence le construit",
    }).map(([key, text]) => [key, () => text]),
  ),
);

const view = defineDeliverableView({
  module: "data",
  deliverable: "data",
  title: "data.app.title",
  client: { title: "data.client.title", group: "data.client.group", icon: "storage" },
  sections: [
    { id: "tables", icon: "table_chart", title: "data.section.tables" },
    {
      id: "summary",
      icon: "description",
      title: "data.section.summary",
      lead: "data.lead.summary",
    },
  ],
});

const POINTS = [
  {
    title: "Ce qui est gardé",
    text: "Le nom, le téléphone, l’e-mail et les rendez-vous de chaque cliente.",
  },
  {
    title: "Ce qui ne l’est jamais",
    text: "Les cartes bancaires : le paiement passe par Stripe, pas par le site.",
  },
  { title: "Où", text: "Sur des serveurs en France, sauvegardés chaque nuit." },
  { title: "Combien de temps", text: "Une cliente sans rendez-vous depuis 3 ans est effacée." },
];
const LEAD = "Ce que le site garde sur vos clientes, et ce qu’il ne garde pas.";

const overview = (state: "open" | "frozen") => ({
  version: "0.1.0",
  state,
  frozenAt: state === "frozen" ? "2027-02-06T10:00:00.000Z" : null,
  signed: false,
  sections: [
    { id: "tables", kind: "list", flat: true, unit: "table", items: 6, groups: 0, toReview: 0 },
    { id: "summary", kind: "summary", flat: false, unit: null, items: 0, groups: 0, toReview: 0 },
  ],
  measures: [],
  items: 6,
  toReview: 0,
  canWrite: true,
  proposable: false,
});

function summaryRead(written: boolean, byKoklo = true): DeliverableSummaryRead {
  return {
    summary: written
      ? {
          lead: LEAD,
          points: POINTS,
          byKoklo,
          writtenBy: byKoklo ? "koklo" : "Awa",
          at: "2027-02-06T10:00:00.000Z",
          version: 1,
        }
      : null,
    canWrite: true,
    hasContent: true,
    shown: written,
    client: "Marie",
  };
}

function makeHost(
  answers: Record<string, (input: Record<string, unknown>) => unknown>,
  permissions = ["data.read", "data.write", "framing.manage"],
) {
  const calls: { id: string; input: Record<string, unknown> }[] = [];
  const module: ModuleHost = {
    projectId: PROJECT,
    version: "0.1.0",
    call: async <Output,>(id: string, input: unknown) => {
      calls.push({ id, input: input as Record<string, unknown> });
      const answer = answers[id];
      if (!answer) throw new Error(`unknown operation ${id}`);
      return answer(input as Record<string, unknown>) as Output;
    },
    can: (permission) => permissions.includes(permission),
    errorOf: () => undefined,
    proposalLabels: {} as ModuleHost["proposalLabels"],
    proposalErrorText: () => undefined,
  };
  return { module, calls };
}

function TeamWindow({ start }: { start: string }) {
  const [path, setPath] = useState(start);
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <DeliverableWindow
        appKey="data"
        path={path}
        params={{}}
        navigate={(next) => setPath(next)}
        view={view}
        t={t}
      />
    </FormatProvider>
  );
}

let at = "";
function ClientWindow({ start }: { start: string }) {
  const [path, setPath] = useState(start);
  at = path;
  return (
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <DeliverableClientSection path={path} navigate={setPath} view={view} t={t} />
      <DeliverableClientScreen
        appKey="data"
        path={path}
        params={{}}
        navigate={(next) => setPath(next)}
        view={view}
        t={t}
      />
    </FormatProvider>
  );
}

describe("the summary section of a deliverable's window (KO-1307)", () => {
  it("shows Koklo's points and where the client reads them, and lets the team change them", async () => {
    let read = summaryRead(true);
    const made = makeHost({
      "data.overview": () => overview("frozen"),
      "data.summary": () => read,
      "data.updateSummary": (input) => {
        read = {
          ...summaryRead(true, false),
          summary: {
            ...(summaryRead(true, false).summary as NonNullable<DeliverableSummaryRead["summary"]>),
            lead: input.lead as string,
            points: input.points as typeof POINTS,
          },
        };
        return read;
      },
    });
    render(
      <ModuleHostProvider host={made.module}>
        <TeamWindow start="/summary" />
      </ModuleHostProvider>,
    );
    const cards = await screen.findByRole("list", { name: "Les points du résumé" });
    expect(
      within(cards)
        .getAllByRole("heading")
        .map((heading) => heading.textContent),
    ).toEqual(POINTS.map((point) => point.title));
    expect(
      screen.getByText(
        "Marie le lit dans Votre projet › Vos données, pour information : rien à valider.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Écrit par Koklo le 6 févr.")).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Modifier" }));
    const lead = screen.getByRole("textbox", { name: "Phrase d’introduction" });
    await user.clear(lead);
    await user.type(lead, "Ce que le site garde.");
    await user.click(screen.getByRole("button", { name: "Retirer le point 4" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    const update = made.calls.find((call) => call.id === "data.updateSummary");
    expect(update?.input).toMatchObject({ lead: "Ce que le site garde.", baseVersion: 1 });
    expect(update?.input.points).toHaveLength(3);
    expect(await screen.findByText("Résumé enregistré.")).toBeTruthy();
    expect(screen.getByText("Modifié par Awa le 6 févr.")).toBeTruthy();
  });

  it("asks Koklo to write it, or write it again", async () => {
    let read = summaryRead(false);
    const made = makeHost({
      "data.overview": () => overview("open"),
      "data.summary": () => read,
      "data.writeSummary": () => {
        read = summaryRead(true);
        return read;
      },
    });
    render(
      <ModuleHostProvider host={made.module}>
        <TeamWindow start="/summary" />
      </ModuleHostProvider>,
    );
    expect(await screen.findByText("Pas encore de résumé pour le client")).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Écrire le résumé avec Koklo" }));
    expect(await screen.findByText("Koklo a écrit le résumé pour le client.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Réécrire le résumé" })).toBeTruthy();
    expect(made.calls.filter((call) => call.id === "data.writeSummary")).toHaveLength(1);
  });

  it("has Koklo write it once the deliverable is frozen, unless the team wrote it", async () => {
    let state: "open" | "frozen" = "open";
    const answers = (read: DeliverableSummaryRead) => ({
      "data.overview": () => overview(state),
      "data.items": () => ({
        section: "tables",
        group: null,
        items: [],
        total: 0,
        page: 1,
        pageSize: 8,
      }),
      "data.summary": () => read,
      "data.writeSummary": () => summaryRead(true),
      "framing.freeze": () => {
        state = "frozen";
        return { deliverable: "data", version: "0.1.0", state: "frozen", changed: true };
      },
    });
    const made = makeHost(answers(summaryRead(false)));
    const view1 = render(
      <ModuleHostProvider host={made.module}>
        <TeamWindow start="/tables" />
      </ModuleHostProvider>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Figer pour v0.1.0" }));
    expect(await screen.findByText(/Koklo a écrit le résumé pour le client\.$/)).toBeTruthy();
    expect(made.calls.some((call) => call.id === "data.writeSummary")).toBe(true);
    view1.unmount();
    state = "open";
    const theirs = makeHost(answers(summaryRead(true, false)));
    render(
      <ModuleHostProvider host={theirs.module}>
        <TeamWindow start="/tables" />
      </ModuleHostProvider>,
    );
    await user.click(await screen.findByRole("button", { name: "Figer pour v0.1.0" }));
    await screen.findByText(/^Données est figé pour v0.1.0/);
    expect(theirs.calls.some((call) => call.id === "data.writeSummary")).toBe(false);
  });
});

const CLIENT: DeliverableClientSummary = {
  summary: {
    lead: LEAD,
    points: POINTS,
    byKoklo: true,
    frozenAt: "2027-02-06T10:00:00.000Z",
    measures: [
      { unit: "table", count: 6 },
      { unit: "field", count: 31 },
    ],
  },
  document: {
    sections: [{ id: "tables", title: "Tables" }],
    items: Array.from({ length: 9 }, (_, index) => ({
      id: index === 0 ? "rendez_vous" : `table_${index}`,
      section: "tables",
      title: index === 0 ? "Rendez-vous" : `Table ${index}`,
      summary: index === 0 ? "Un rendez-vous pris par une cliente" : "",
      group: null,
      sheet: {
        rows: [{ label: "Rôle", value: "Un rendez-vous pris par une cliente" }],
        table: { title: "Champs", columns: ["Champ", "Type"], rows: [["id", "identifiant"]] },
      },
    })),
  },
};

describe("the client's page of a deliverable (KO-1307, board FinMarieDonnees)", () => {
  it("shows the points for information, with nothing to validate, who wrote them and the team's document", async () => {
    const made = makeHost({ "data.clientSummary": () => CLIENT }, ["data.clientRead"]);
    render(
      <ModuleHostProvider host={made.module}>
        <ClientWindow start="/data" />
      </ModuleHostProvider>,
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Vos données" })).toBeTruthy();
    expect(screen.getByText(LEAD)).toBeTruthy();
    expect(
      screen.getByText(
        "Pour information : vous n’avez rien à valider ici. Votre signature de la version couvre l’ensemble.",
      ),
    ).toBeTruthy();
    expect(screen.getAllByRole("definition")[0]?.closest("dl")?.getAttribute("aria-label")).toBe(
      "Les points du résumé",
    );
    expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual(
      POINTS.map((point) => point.title),
    );
    expect(
      screen.getByText(
        "Résumé en clair écrit par Koklo. Document de l’équipe : 6 tables, 31 champs, figé le 6 févr.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Valider/ })).toBeNull();
    // Her sidebar's entry under the agency's group.
    expect(screen.getByRole("list", { name: "Comment l’agence le construit" })).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Un mot pas clair ?" }));
    expect(openPanel).toHaveBeenCalledWith("koklo");
    await user.click(screen.getByRole("button", { name: "Voir le document complet" }));
    expect(at).toBe("/data/document");
    expect(await screen.findByRole("heading", { name: "Le document complet" })).toBeTruthy();
    expect(screen.getByText("1–8 sur 9")).toBeTruthy();
    expect(screen.queryByText(/YAML/)).toBeNull();
    await user.click(screen.getByText("Rendez-vous"));
    expect(at).toBe("/data/document/tables/rendez_vous");
    expect(await screen.findByRole("table", { name: "Champs" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retour au document" }));
    expect(at).toBe("/data/document");
  });

  it("says nothing is there yet, and draws no sidebar entry, before the version is handed to her", async () => {
    const made = makeHost(
      { "data.clientSummary": () => ({ summary: null, document: { sections: [], items: [] } }) },
      ["data.clientRead"],
    );
    render(
      <ModuleHostProvider host={made.module}>
        <ClientWindow start="/data" />
      </ModuleHostProvider>,
    );
    expect(await screen.findByText("Vos données n’est pas encore là")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Comment l’agence le construit" })).toBeNull();
  });

  it("reads her place in the deliverable's pages", () => {
    expect(readClientPlace("/data", "/data")).toEqual({
      document: false,
      page: 1,
      section: null,
      item: null,
    });
    expect(readClientPlace("/data/document?page=2", "/data")).toMatchObject({
      document: true,
      page: 2,
    });
    expect(readClientPlace("/data/document/tables/rendez_vous", "/data")).toMatchObject({
      section: "tables",
      item: "rendez_vous",
    });
  });
});
