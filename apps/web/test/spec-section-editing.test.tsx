import { specBatchSubmitInputSchema } from "@koklo/contract";
import { act, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { Editor } from "@tiptap/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fake, serveProposals } from "./support/proposals.tsx";
import {
  commitOnSubmit,
  renderTechnical,
  serveTechnical,
  techSection,
} from "./support/technical.tsx";
import { polyfillRadix, procedures, resetWebMocks, watchUrl } from "./support/web-mocks.ts";

vi.mock("next/navigation", async () => {
  const m = await import("./support/web-mocks.ts");
  return {
    useRouter: () => m.router,
    usePathname: () => m.pathname.current,
    useSearchParams: m.useSearchParams,
  };
});
vi.mock("../src/lib/auth-client.ts", async () => ({
  authClient: (await import("./support/web-mocks.ts")).authClient,
}));
vi.mock("../src/lib/orpc.ts", async () => ({
  orpc: (await import("./support/web-mocks.ts")).orpc,
}));

/** TK-115l : le texte d'une section se modifie à la main, et une rédaction proposée se corrige avant acceptation. */
/** jsdom ne mesure rien : sans ces rectangles vides, ProseMirror échoue en suivant le curseur après une saisie. */
const noRects = () => [] as unknown as DOMRectList;
beforeAll(() => {
  for (const type of [Text, Range, Element]) {
    Object.assign(type.prototype, {
      getClientRects: noRects,
      getBoundingClientRect: () => new DOMRect(),
    });
  }
});

beforeEach(() => {
  resetWebMocks();
  polyfillRadix();
  watchUrl();
  localStorage.clear();
});

const SECTIONS = [
  techSection(1, "securite", "validee", "### Secrets\n\n- Clé `DATABASE_URL` par /env/<nom>."),
  techSection(2, "exploitation", "a_rediger"),
];
const open = (role: Parameters<typeof serveTechnical>[0] = "owner", slug = "securite") => {
  serveTechnical(role, { sections: SECTIONS });
  commitOnSubmit(procedures.specBatchSubmit);
  return renderTechnical({ search: `tab=document&s=${slug}` });
};
const editor = (title: RegExp) => screen.findByRole("textbox", { name: title });
/** jsdom ne rend pas la frappe dans ProseMirror : le texte est ajouté par l'éditeur, comme le ferait la saisie. */
const typeAtEnd = async (box: HTMLElement, text: string) => {
  const { editor } = box as HTMLElement & { editor: Editor };
  await act(async () => {
    editor.chain().focus("end").insertContent(` ${text}`).run();
  });
};
const save = () => screen.getByRole("button", { name: "Enregistrer la section" });
const sent = () =>
  procedures.specBatchSubmit.mock.calls[0]?.[0] as { operations: Array<{ markdown: string }> };

// biome-ignore lint/complexity/noExcessiveLinesPerFunction: suite de cas, un test par comportement
describe("modifier une section d'un document", () => {
  it("« Modifier » ouvre le texte ; un seul lot, le code et les <repères> gardés", async () => {
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Modifier" }));
    const box = await editor(/Texte de la section/);
    expect(box).toHaveTextContent("DATABASE_URL");
    expect(save()).toBeDisabled();
    await typeAtEnd(box, "Rotation trimestrielle.");
    await waitFor(() => expect(save()).toBeEnabled());
    await userEvent.click(save());
    await waitFor(() => expect(procedures.specBatchSubmit).toHaveBeenCalledTimes(1));
    expect(specBatchSubmitInputSchema.safeParse(sent()).success).toBe(true);
    expect(sent().operations).toEqual([
      {
        kind: "doc.section.update",
        specId: "DOC-securite",
        deliverable: "technical",
        markdown: expect.stringContaining("Rotation trimestrielle."),
      },
    ]);
    expect(sent().operations[0]?.markdown).toContain("`DATABASE_URL` par /env/<nom>.");
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  });

  it("« Annuler » sans changement ferme ; avec changement, il faut confirmer", async () => {
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Modifier" }));
    await editor(/Texte de la section/);
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Modifier" }));
    await typeAtEnd(await editor(/Texte de la section/), "Brouillon.");
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Abandonner vos modifications ?",
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Abandonner" }));
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(screen.queryByText("Brouillon.")).toBeNull();
    expect(procedures.specBatchSubmit).not.toHaveBeenCalled();
  });

  it("le brouillon survit à la fermeture de l'écran : « Reprendre mon brouillon »", async () => {
    const first = open();
    await userEvent.click(await screen.findByRole("button", { name: "Modifier" }));
    await typeAtEnd(await editor(/Texte de la section/), "Gardé de côté.");
    await waitFor(() => expect(save()).toBeEnabled());
    first.unmount();
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Reprendre mon brouillon" }));
    expect(await editor(/Texte de la section/)).toHaveTextContent("Gardé de côté.");
  });

  it("section à rédiger : « Écrire moi-même » à côté de l'agent", async () => {
    open("owner", "exploitation");
    await userEvent.click(await screen.findByRole("button", { name: "Écrire moi-même" }));
    await typeAtEnd(await editor(/Texte de la section/), "Astreinte le soir.");
    await waitFor(() => expect(save()).toBeEnabled());
  });

  it("designer : lecture seule", async () => {
    open("designer");
    await screen.findByText("Secrets");
    expect(screen.queryByRole("button", { name: /Modifier|Écrire moi-même/ })).toBeNull();
  });

  it("une rédaction proposée se corrige puis s'accepte avec le texte corrigé", async () => {
    serveTechnical("owner", { sections: SECTIONS });
    serveProposals([
      fake(1, {
        kind: "doc_section",
        title: "Exploitation",
        content: {
          specId: "DOC-exploitation",
          title: "Exploitation",
          markdown: "Retour arrière en 5 minutes.",
        },
      }),
    ]);
    renderTechnical({ search: "tab=document&s=exploitation&view=review" });
    const proposal = await screen.findByRole("region", { name: "Proposition de l'agent" });
    await userEvent.click(within(proposal).getByRole("button", { name: "Modifier" }));
    await typeAtEnd(await editor(/Texte de la section/), "Astreinte.");
    await userEvent.click(screen.getByRole("button", { name: "Accepter la version modifiée" }));
    await waitFor(() => expect(procedures.proposalDecide).toHaveBeenCalled());
    expect(procedures.proposalDecide.mock.calls[0]?.[0]).toMatchObject({
      decision: "accept",
      edited: {
        specId: "DOC-exploitation",
        markdown: expect.stringContaining("Astreinte."),
      },
    });
  });
});
