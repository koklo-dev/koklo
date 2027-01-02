import type { ModuleHost } from "@koklo/shell";

/**
 * The Tickets module's read for /dev/shell (KO-901): `?open=tickets` opens its window on board FinTicketsDecoupage,
 * v0.1.0 signed by Marie and not broken down yet, Koklo proposing 14 tickets; `&tickets=sprints` once its 14 tickets
 * exist, in 2 sprints with 9 done and 2 agents at work (board FinTickets); `&tickets=none` before any version is signed;
 * `loading` never answers; `failed` cannot read. The signed version's card in Versions (`?versions=signed`, board
 * FinVersionsSignee) reads the same, so it offers `Générer les tickets`.
 */
export type TicketsDemo = "decoupage" | "sprints" | "none" | "loading" | "failed";

const DEMOS: readonly TicketsDemo[] = ["sprints", "none", "loading", "failed"];

export const ticketsDemoOf = (value: string | null): TicketsDemo =>
  DEMOS.find((demo) => demo === value) ?? "decoupage";

/** `tickets.overview` as the module answers it for the board's project. */
function overviewOf(demo: TicketsDemo) {
  const base = {
    version: { number: "0.1.0", state: "validated" },
    brokenDown: false,
    proposed: 14,
    tickets: { total: 0, done: 0 },
    sprints: [],
    agents: { working: 0 },
    canManage: true,
  };
  if (demo === "none") return { ...base, version: null, proposed: null };
  if (demo !== "sprints") return base;
  return {
    ...base,
    version: { number: "0.1.0", state: "construction" },
    brokenDown: true,
    proposed: null,
    tickets: { total: 14, done: 9 },
    sprints: [
      { number: 1, startsOn: "2027-02-10", endsOn: "2027-02-17", total: 7, done: 7 },
      { number: 2, startsOn: "2027-02-18", endsOn: "2027-02-24", total: 7, done: 2 },
    ],
    agents: { working: 2 },
  };
}

export function withDemoTickets(host: ModuleHost, demo: TicketsDemo): ModuleHost {
  const answer = <Output>(operation: string, input: unknown, next: ModuleHost["call"]) => {
    if (operation !== "tickets.overview") return next<Output>(operation, input);
    if (demo === "loading") return new Promise<Output>(() => undefined);
    if (demo === "failed") return Promise.reject(new Error("The demo cannot read the tickets."));
    return Promise.resolve(overviewOf(demo) as Output);
  };
  const read = host.read?.bind(host);
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) =>
      answer<Output>(operation, input, host.call.bind(host)),
    ...(read
      ? {
          read: <Output>(operation: string, input: unknown) =>
            answer<Output>(operation, input, read),
        }
      : {}),
  };
}
