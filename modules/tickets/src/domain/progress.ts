/**
 * Pure rules of the client's `Avancement` (KO-912): how ready each feature of the version being built is, from the
 * tickets that carry it, and the dates of the six steps she reads. Never a ticket, a person or an agent: only what the
 * features and the calendar say.
 */
import { addCalendarDays } from "@koklo/kit/time";
import type { SprintFact } from "./tickets.ts";

/** A feature's readiness: `Prête`, `En construction`, `À venir`. */
export const READINESS = ["ready", "building", "coming"] as const;
export type Readiness = (typeof READINESS)[number];

/** A ticket, as far as readiness reads it. */
export interface CarryingTicket {
  readonly featureIds: readonly string[];
  readonly state: string;
}

/**
 * A feature is ready when every ticket carrying it is done, being built when one of them is started (in progress, in
 * review or done), else to come; a feature no ticket carries is to come.
 */
export function featureReadiness(featureId: string, tickets: readonly CarryingTicket[]): Readiness {
  const carrying = tickets.filter((ticket) => ticket.featureIds.includes(featureId));
  if (carrying.length === 0) return "coming";
  if (carrying.every((ticket) => ticket.state === "done")) return "ready";
  return carrying.some((ticket) => ticket.state !== "to_do") ? "building" : "coming";
}

/** A group is ready when all its features are, to come when none is started, else being built. */
export function groupReadiness(features: readonly Readiness[]): Readiness {
  if (features.length > 0 && features.every((state) => state === "ready")) return "ready";
  return features.every((state) => state === "coming") ? "coming" : "building";
}

/** `2027-02-24` plus some days, as a calendar date. */
export const addDays = (date: string, days: number): string => addCalendarDays(date, days);

/** The trials take a week, then the site goes live: an estimate until Acceptance and Delivery say (sprints 10, 11). */
export const TRIAL_DAYS = 7;

/** Where in its month a day falls, for `début mars`, `mi-mars`, `fin mars`. */
export type MonthPart = "early" | "mid" | "late";
export const monthPartOf = (date: string): MonthPart => {
  const day = Number(date.slice(8, 10));
  return day <= 10 ? "early" : day <= 20 ? "mid" : "late";
};

/** What the steps' dates come from. */
export interface StepFacts {
  /** When the idea was published (an instant); null where the Idea does not say. */
  readonly ideaPublishedAt: string | null;
  /** When the version was handed to her (an instant). */
  readonly handedAt: string | null;
  /** When she signed it (an instant). */
  readonly signedAt: string | null;
  readonly sprints: readonly SprintFact[];
  /** Her acceptance campaign's first and last days (calendar dates), once one is open (KO-1012). */
  readonly campaign?: { readonly startsOn: string; readonly endsOn: string } | null;
}

export interface Steps {
  readonly idea: string | null;
  readonly preparation: string | null;
  readonly validation: string | null;
  /** The last day of the last sprint (a calendar date): `jusqu’au 24 févr.`. */
  readonly construction: string | null;
  /** The day after (a calendar date): `vers le 25 févr.`; the campaign's first day once one is open. */
  readonly trials: string | null;
  /** The campaign's last day once one is open (`du 25 févr. au 3 mars`); null while the trials are an estimate. */
  readonly trialsEnd: string | null;
  /** A week of trials later (a calendar date), said by its part of the month: `début mars`. */
  readonly live: string | null;
}

/** The six steps' dates: what happened, then the sprints' end and the estimates after it. */
export function stepsOf(facts: StepFacts): Steps {
  const last = [...facts.sprints].sort((a, b) => a.number - b.number).at(-1);
  const construction = last?.endsOn ?? null;
  return {
    idea: facts.ideaPublishedAt,
    preparation: facts.handedAt,
    validation: facts.signedAt,
    construction,
    trials: facts.campaign?.startsOn ?? (construction ? addDays(construction, 1) : null),
    trialsEnd: facts.campaign?.endsOn ?? null,
    live: construction ? addDays(construction, 1 + TRIAL_DAYS) : null,
  };
}
