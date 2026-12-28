import type { ModuleHost } from "@koklo/shell";

/**
 * The Functional spec for /dev/shell (`?open=functional`): nothing written yet (board FinCadrageVide), or with
 * `&spec=written` the demo's groups and the features of the deposit's payment (board FinCadrageFonctionnalite). The
 * host answers the module's reads from this data; there is no API.
 */
const GROUPS = [
  ["prestations", "Prestations", 3],
  ["reservation", "Réservation d’un créneau", 12],
  ["paiement", "Paiement de l’acompte", 4],
  ["rappels", "Rappels", 3],
  ["agenda", "Agenda du salon", 4],
  ["connexion", "Connexion de l’équipe du salon", 2],
] as const;

const CRITERIA = [
  "Le montant de l’acompte s’affiche avant le paiement.",
  "Le paiement passe par Stripe : aucune carte n’est enregistrée chez nous.",
  "Sans paiement réussi, le créneau est libéré au bout de 10 minutes.",
  "La cliente reçoit un reçu par e-mail.",
  "Annulée plus de 24 h avant, la réservation est remboursée.",
].map((text, index) => ({ id: `C${index + 1}`, text }));

const SHEET = {
  id: "F-016",
  group: "paiement",
  title: "Payer un acompte",
  summary: "Elle paie 10 € en réservant ; la somme est déduite du prix au salon.",
  description: "",
  criteria: CRITERIA,
  plannedFor: "0.1.0",
  addedIn: "0.1.0",
  source: { page: "besoin", version: 1 },
  version: 1,
};

const OTHERS = ["Rembourser un acompte", "Recevoir un reçu", "Voir les acomptes reçus"];

function features() {
  let number = 0;
  return GROUPS.flatMap(([group, title, count]) =>
    Array.from({ length: count }, (_, index) => {
      number += 1;
      const id = `F-${String(number).padStart(3, "0")}`;
      const sheet = id === SHEET.id;
      const other = group === "paiement" ? OTHERS[index % OTHERS.length] : undefined;
      return {
        id,
        group,
        title: sheet ? SHEET.title : (other ?? `${title} ${index + 1}`),
        summary: sheet ? SHEET.summary : "",
        criteriaCount: sheet ? CRITERIA.length : 2,
        plannedFor: "0.1.0",
      };
    }),
  );
}

const VERSIONS = [{ number: "0.1.0", current: true, signed: false }];

/** The host given, answering the Functional module's reads from the demo. */
export function withDemoFunctional(host: ModuleHost, written: boolean): ModuleHost {
  const groups = written
    ? GROUPS.map(([id, title]) => ({ id, title, description: "", version: 1 }))
    : [];
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
      const answer = (value: unknown) => Promise.resolve(value as Output);
      if (operation === "functional.list") {
        return answer({
          canWrite: true,
          versions: VERSIONS,
          groups: groups.map((group) => ({ ...group, featureCount: 0, criteriaCount: 0 })),
          features: written ? features() : [],
        });
      }
      if (operation === "functional.get") {
        return answer({ canWrite: true, versions: VERSIONS, feature: SHEET });
      }
      // The empty state says which version of the idea Koklo will read.
      if (operation === "idea.get") return answer({ published: { version: 1 } });
      return host.call<Output>(operation, input);
    },
  };
}
