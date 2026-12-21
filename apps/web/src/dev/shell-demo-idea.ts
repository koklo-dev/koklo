import type { ModuleHost } from "@koklo/shell";

/**
 * What the Idea's windows show on /dev/shell (KO-307): the board's idea, published for the client's side
 * (FinMarieIdee) or being read by the team (FinIdeeCommentaire), and Marie's comment on the second page. There is no API: the
 * host answers the module's operations from this data, in this page's memory.
 */
const AT = "2026-02-12";

const PAGES = [
  {
    id: "besoin",
    text: "Aujourd’hui, le Salon Lumière prend tous ses rendez-vous par téléphone et par message. Marie les note dans un cahier.\n\nUn rendez-vous sur cinq n’est pas honoré, et le téléphone prend une heure par jour.\n\nLe salon veut que sa clientèle réserve un créneau en ligne, à toute heure, et paie un acompte pour confirmer.",
  },
  {
    id: "pour-qui",
    text: "Les clientes du salon, surtout sur téléphone, souvent entre deux rendez-vous.\n\nMarie et ses deux employées, qui voient le planning du jour et bloquent leurs absences.",
  },
  {
    id: "objectifs",
    text: "Moitié moins de rendez-vous manqués dans six mois.\n\nUne heure de téléphone gagnée chaque jour.\n\nUn planning à jour, sans cahier.",
  },
  { id: "perimetre", text: "Pas de vente de produits en ligne dans cette version." },
  {
    id: "concurrence",
    text: "Deux salons voisins prennent déjà les réservations en ligne, sans acompte.",
  },
] as const;

const page = (id: string, contentMd: string) => ({
  id,
  required: id === "besoin",
  status: "stable",
  contentMd,
  dismissed: false,
  version: 1,
});

/** Marie's comment, then Awa's answer when `answered`. */
export function demoIdeaComments(answered: boolean) {
  const marie = {
    id: "demo-comment",
    parentId: null,
    page: "pour-qui",
    body: "On a aussi des clients hommes, pas seulement des clientes. Et beaucoup réservent pour leurs enfants.",
    side: "client" as const,
    status: answered ? ("answered" as const) : ("open" as const),
    createdAt: `${AT}T11:40:00.000Z`,
    mine: false,
    author: "Marie Lefèvre",
  };
  const awa = {
    id: "demo-answer",
    parentId: "demo-comment",
    page: "pour-qui",
    body: "Bien vu : je remplace « les clientes » par « la clientèle du salon » et j’ajoute les enfants.",
    side: "team" as const,
    status: "answered" as const,
    createdAt: `${AT}T14:00:00.000Z`,
    mine: false,
    author: "Awa Diallo",
  };
  return answered ? [marie, awa] : [marie];
}

type Services = Pick<ModuleHost, "proposalLabels" | "proposalErrorText">;

/**
 * The host of the Idea's windows for the demo: `client` reads the published idea and her thread, with Awa's answer
 * (what waits for her); `team` reads the pages as drafts and Marie's comment, still to answer.
 */
export function demoIdeaHost(services: Services, side: "client" | "team"): ModuleHost {
  const client = side === "client";
  const comments = demoIdeaComments(client).map((comment) =>
    client && comment.side === "client" ? { ...comment, mine: true } : comment,
  );
  return {
    projectId: "demo-project",
    can: () => true,
    errorOf: () => undefined,
    ...services,
    call: (async (operation: string) => {
      if (operation === "idea.get") {
        return {
          pages: PAGES.filter(
            (entry) => !client || ["besoin", "pour-qui", "objectifs"].includes(entry.id),
          ).map((entry) => page(entry.id, entry.text)),
          canWrite: !client,
          canPublish: !client,
          published: client ? { version: 1, publishedAt: "2026-02-02T10:00:00.000Z" } : null,
        };
      }
      if (operation === "idea.comments") {
        return {
          comments,
          agency: "Atelier Lumière",
          canComment: client,
          canReply: !client,
        };
      }
      return { id: "demo-new", status: "open", createdAt: new Date().toISOString() };
    }) as ModuleHost["call"],
  };
}
