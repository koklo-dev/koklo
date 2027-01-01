// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SALON_DOMAINS, SALON_TABLES } from "../src/demo/salon.ts";
import DataScreen, { editorOf } from "../src/ui/app/data-screen.tsx";
import { dataOf, draftOf } from "../src/ui/app/table-editor.tsx";

let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
}));

afterEach(cleanup);

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const creneaux = SALON_TABLES.find((table) => table.id === "creneaux")!;

/** The module's operations, answered from the salon's model; `refuse` makes the save fail with that error. */
function host({
  canWrite = true,
  refuse,
}: {
  canWrite?: boolean;
  refuse?: { key: string; params: Record<string, unknown> };
} = {}) {
  const calls: { id: string; input: Record<string, unknown> }[] = [];
  const answer = (id: string, input: Record<string, unknown>): unknown => {
    switch (id) {
      case "data.item":
        return {
          item: { id: "creneaux", version: 3, group: "reservations" },
          group: { id: "reservations", title: "Réservations", description: "" },
          data: { ...creneaux },
          sheet: { rows: [], table: null },
          file: null,
          canWrite,
        };
      case "data.groups":
        return { section: "tables", groups: SALON_DOMAINS.map((d) => ({ ...d, count: 1 })) };
      case "data.diagram":
        return {
          domains: SALON_DOMAINS.map((domain) => ({
            ...domain,
            tables: SALON_TABLES.filter((t) => t.group === domain.id).map(({ id, title }) => ({
              id,
              title,
            })),
          })),
          ungrouped: [],
          links: [],
          tables: 6,
        };
      case "data.updateItem":
        if (refuse) throw Object.assign(new Error("refused"), refuse);
        return { item: { id: "creneaux", version: 4, group: "reservations" } };
      case "data.moveItem":
        return { item: { id: "creneaux", version: 5, group: input.group } };
      case "data.createItem":
        return { item: { id: "avis", version: 1, group: input.group ?? null } };
      default:
        throw new Error(`unexpected ${id}`);
    }
  };
  current = {
    projectId: PROJECT,
    call: async <Output,>(id: string, input: unknown) => {
      calls.push({ id, input: input as Record<string, unknown> });
      return answer(id, input as Record<string, unknown>) as Output;
    },
    can: () => true,
    errorOf: (error) => {
      const { key, params } = error as { key?: string; params?: Record<string, string> };
      return key ? { key, params: params ?? {} } : undefined;
    },
    proposalLabels: {} as ModuleHost["proposalLabels"],
    proposalErrorText: () => undefined,
  };
  return calls;
}

function open(path: string) {
  const navigate = vi.fn();
  render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      <DataScreen appKey="data" path={path} params={{}} navigate={navigate} />
    </FormatProvider>,
  );
  return { navigate, user: userEvent.setup() };
}

describe("editing a table by hand (KO-1304)", () => {
  it("reads the editor's address from the window's path", () => {
    expect(editorOf("/tables/reservations/creneaux?edit=1")).toEqual({
      id: "creneaux",
      group: "reservations",
    });
    expect(editorOf("/tables/-?new=1")).toEqual({ id: null, group: null });
    expect(editorOf("/tables/salon?new=1")).toEqual({ id: null, group: "salon" });
    expect(editorOf("/tables/reservations/creneaux")).toBeNull();
    expect(editorOf("/samples/-/demo?edit=1")).toBeNull();
  });

  it("keeps what the form does not edit, and makes a field citing a table a uuid", () => {
    const draft = draftOf({ ...creneaux });
    expect(draft.fields[0]).toMatchObject({ name: "id", primary: true, required: true });
    draft.fields[2] = { ...draft.fields[2]!, reference: "clientes", type: "timestamp", note: "  " };
    const written = dataOf(draft);
    expect((written.fields as unknown[])[0]).toEqual({
      name: "id",
      type: "uuid",
      required: true,
      personal: false,
      primary: true,
    });
    expect((written.fields as unknown[])[2]).toEqual({
      name: "debut",
      type: "uuid",
      required: true,
      personal: false,
      reference: "clientes",
    });
  });

  it("changes a field and a relation, then saves with the version read and moves the table", async () => {
    const calls = host();
    const { navigate, user } = open("/tables/reservations/creneaux?edit=1");
    const name = await screen.findByRole("textbox", { name: "Nom du champ 4" });
    expect(screen.getByRole("heading", { name: /Modifier creneaux/ })).toBeTruthy();
    await user.clear(name);
    await user.type(name, "fin_prevue");
    await user.selectOptions(screen.getByRole("combobox", { name: "Domaine" }), "salon");
    await user.click(screen.getByRole("button", { name: "Ajouter une relation" }));
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Table de la relation 2" }),
      "prestations",
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Cardinalité de la relation 2" }),
      "n-n",
    );
    await user.click(screen.getByRole("button", { name: "Retirer le champ 3" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    const update = calls.find((call) => call.id === "data.updateItem");
    expect(update?.input).toMatchObject({ section: "tables", id: "creneaux", baseVersion: 3 });
    const written = update?.input.data as { fields: { name: string }[]; relations: unknown[] };
    expect(written.fields.map((f) => f.name)).toEqual(["id", "employee_id", "fin_prevue"]);
    expect(written.relations).toEqual([
      { target: "employees", cardinality: "n-1" },
      { target: "prestations", cardinality: "n-n" },
    ]);
    expect(calls.find((call) => call.id === "data.moveItem")?.input).toMatchObject({
      id: "creneaux",
      baseVersion: 4,
      group: "salon",
    });
    expect(navigate).toHaveBeenCalledWith("/tables/salon/creneaux");
  });

  it("says the server's refusal with the field's name, and keeps what was typed", async () => {
    host({
      refuse: {
        key: "data.error.unknownReference",
        params: { field: "employee_id", table: "employees" },
      },
    });
    const { navigate, user } = open("/tables/reservations/creneaux?edit=1");
    await user.click(await screen.findByRole("button", { name: "Enregistrer" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Le champ « employee_id » cite la table employees, qui n’existe pas.",
    );
    expect(navigate).not.toHaveBeenCalled();
    cleanup();
    host({ refuse: { key: "kit.error.editedMeanwhile", params: {} } });
    const again = open("/tables/reservations/creneaux?edit=1");
    await again.user.click(await screen.findByRole("button", { name: "Enregistrer" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /modifié cette table entre-temps/,
    );
  });

  it("adds a table to the open domain, with a field citing another table", async () => {
    const calls = host();
    const { navigate, user } = open("/tables/clientes?new=1");
    await user.type(await screen.findByRole("textbox", { name: "Nom" }), "Avis");
    await user.click(screen.getByRole("button", { name: "Ajouter un champ" }));
    await user.type(screen.getByRole("textbox", { name: "Nom du champ 1" }), "cliente_id");
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Table citée par le champ 1" }),
      "clientes",
    );
    expect(
      (screen.getByRole("combobox", { name: "Type du champ 1" }) as HTMLSelectElement).value,
    ).toBe("uuid");
    await user.click(screen.getByRole("checkbox", { name: "Obligatoire" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(calls.find((call) => call.id === "data.createItem")?.input).toEqual({
      projectId: PROJECT,
      section: "tables",
      group: "clientes",
      data: {
        title: "Avis",
        role: "",
        fields: [
          {
            name: "cliente_id",
            type: "uuid",
            required: true,
            personal: false,
            reference: "clientes",
          },
        ],
        relations: [],
      },
    });
    expect(navigate).toHaveBeenCalledWith("/tables/clientes/avis");
  });

  it("shows a table that can no longer change without letting it be saved, and goes back on Annuler", async () => {
    host({ canWrite: false });
    const { navigate, user } = open("/tables/reservations/creneaux?edit=1");
    expect(await screen.findByText(/ne se modifie plus/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Enregistrer" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    const form = screen.getByRole("form");
    await user.click(
      within(form).getAllByRole("button", { name: "Annuler" }).at(-1) as HTMLElement,
    );
    expect(navigate).toHaveBeenCalledWith("/tables/reservations/creneaux");
  });
});
