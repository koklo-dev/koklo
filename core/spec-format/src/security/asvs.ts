import {
  ASVS_CHAPTERS,
  type AsvsChapter,
  type AsvsFile,
  type AsvsLevel,
  type AsvsRequirement,
  type DataEntry,
} from "../entities/index.ts";
import { isPersonalData } from "./blockers.ts";

/** ASVS level (A6, B797) and coverage per chapter (B798). No embedded catalog; pure functions. */
type Categorized = readonly Pick<DataEntry, "categorie">[];

/** Recommended level: 2 as soon as data about a person is classified, otherwise 1. */
export const recommendedAsvsLevel = (entries: Categorized): AsvsLevel =>
  entries.some((entry) => isPersonalData(entry.categorie)) ? 2 : 1;

/** Applied level: human input wins over the recommendation. */
export const effectiveAsvsLevel = (
  file: Pick<AsvsFile, "niveau"> | undefined,
  entries: Categorized,
): AsvsLevel => file?.niveau ?? recommendedAsvsLevel(entries);

export interface ChapterCoverage {
  readonly chapitre: AsvsChapter;
  readonly answered: number;
  readonly total: number;
  /** Where it is handled: the chapter's answers, without duplicates. */
  readonly where: readonly string[];
  /** `to_check`: no listed requirement, never "covered". */
  readonly state: "covered" | "missing" | "to_check";
}

export interface AsvsCoverage {
  readonly chapters: readonly ChapterCoverage[];
  readonly answered: number;
  readonly total: number;
}

function chapterCoverage(
  chapitre: AsvsChapter,
  requirements: readonly AsvsRequirement[],
): ChapterCoverage {
  const listed = requirements.filter((requirement) => requirement.chapitre === chapitre);
  const answers = listed.flatMap(({ reponse }) => (reponse === undefined ? [] : [reponse]));
  const covered = answers.length === listed.length ? "covered" : "missing";
  return {
    chapitre,
    answered: answers.length,
    total: listed.length,
    where: [...new Set(answers)],
    state: listed.length === 0 ? "to_check" : covered,
  };
}

/** The nine chapters, over the requirements of a level lower than or equal to the effective level. */
export function asvsCoverage(
  requirements: readonly AsvsRequirement[],
  level: AsvsLevel,
): AsvsCoverage {
  const applicable = requirements.filter((requirement) => requirement.niveau <= level);
  const chapters = ASVS_CHAPTERS.map((chapter) => chapterCoverage(chapter, applicable));
  return {
    chapters,
    answered: chapters.reduce((sum, chapter) => sum + chapter.answered, 0),
    total: applicable.length,
  };
}
