import type { DocSection } from "./use-architecture-document.ts";

/** Lecture d'un document (maquette 13 l.273-325, 750-800) : sections ordonnées par leur préfixe NN, manques. */

/** « 03 » : le numéro du fichier `architecture/overview/NN-<slug>.md`. */
export const sectionNumber = (num: number): string => String(num).padStart(2, "0");

/** Section ouverte : celle de `?s=`, sinon la première (l'ordre est celui du serveur). */
export const selectedSectionOf = <T extends Pick<DocSection, "slug">>(
  sections: readonly T[],
  slug: string | undefined,
): T | undefined => sections.find((section) => section.slug === slug) ?? sections[0];

/** « Ce qui manque encore » : une ligne par section à rédiger. */
export const docGapsOf = (sections: readonly Pick<DocSection, "status" | "title">[]): string[] =>
  sections
    .filter((section) => section.status === "a_rediger")
    .map((section) => `${section.title} : section vide.`);
