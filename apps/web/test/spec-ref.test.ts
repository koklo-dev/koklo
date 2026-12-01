import { describe, expect, it } from "vitest";
import { refHrefOf, splitRefs } from "../src/lib/spec-ref.ts";

const P = "7d1f6c1e-0b0a-4c55-9d63-1d2f7d6a1b01";
const base = `/projects/${P}/spec`;

describe("adresse d'un identifiant cité (TK-115k)", () => {
  it.each([
    ["F-001", "functional?tab=features&sel=F-001"],
    ["R-004", "functional?tab=rules&sel=R-004"],
    ["RL-gerant", "functional?tab=roles&sel=RL-gerant"],
    ["P-reserver", "functional?tab=flows&sel=P-reserver"],
    ["T-client", "data?tab=tables&sel=T-client"],
    ["C-api", "architecture?tab=components&c=C-api"],
    ["ADR-003", "architecture?tab=decisions&d=ADR-003"],
    ["ST-api", "technical?tab=stack&sel=ST-api"],
    ["NFR-001", "technical?tab=nfr&nfr=NFR-001"],
    ["NFR-latence", "technical?tab=nfr&nfr=NFR-latence"],
    ["SEC-T08", "security?tab=threats&threat=SEC-T08"],
  ])("%s", (id, tail) => {
    expect(refHrefOf(P, id)).toBe(`${base}/${tail}`);
  });

  it("un point d'accès se reconnaît à son type ; le reste n'a pas d'adresse", () => {
    expect(refHrefOf(P, "reservations.creer", "endpoint")).toBe(
      `${base}/technical?tab=api&op=reservations.creer`,
    );
    for (const id of ["", "limite", "S-accueil", "ADR-3", "C-", "api"]) {
      expect(refHrefOf(P, id)).toBeNull();
    }
  });
});

describe("identifiants repérés dans un texte (TK-115k)", () => {
  const refs = (text: string) => splitRefs(text).flatMap((part) => (part.ref ? [part.text] : []));

  it("les cite dans l'ordre, ponctuation comprise, sans perdre de texte", () => {
    const text = "Voir ADR-003, C-service-notifications (F-001) et la règle R-002.";
    expect(refs(text)).toEqual(["ADR-003", "C-service-notifications", "F-001", "R-002"]);
    expect(
      splitRefs(text)
        .map((part) => part.text)
        .join(""),
    ).toBe(text);
  });

  it("ni dans un chemin, ni collé à un mot, ni sur un mot ordinaire", () => {
    expect(refs("architecture/adr/ADR-003-base.md components/C-api.yaml")).toEqual([]);
    expect(refs("XADR-003 e-mail A-t-il VF-001 F-001a")).toEqual([]);
  });
});
