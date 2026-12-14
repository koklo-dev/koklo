import { describe, expect, it } from "vitest";
import {
  defineSeed,
  manifestIssues,
  type SeedArgs,
  seedPlanOf,
  seedStateIssues,
  seedStatesOf,
} from "../src/index.ts";
import { moduleOf, untyped } from "./helpers.ts";

const noop = async (_args: SeedArgs) => undefined;

const idea = moduleOf("idea", {
  seed: defineSeed({
    run: noop,
    states: [
      { name: "idea-published", summary: "An idea is published.", run: noop },
      {
        name: "idea-commented",
        summary: "Marie commented the published idea.",
        extends: "idea-published",
        run: noop,
      },
    ],
  }),
});
const tickets = moduleOf("tickets", { seed: defineSeed({ run: noop }) });

describe("seed states", () => {
  it("lists the platform's states, then each module's", () => {
    expect(seedStatesOf([idea, tickets]).map((state) => [state.name, state.owner])).toEqual([
      ["empty", "core"],
      ["default", "core"],
      ["idea-published", "idea"],
      ["idea-commented", "idea"],
    ]);
  });

  it("only resets for empty", () => {
    expect(seedPlanOf([idea], "empty")).toEqual({ state: "empty", world: false, steps: [] });
  });

  it("runs every module's seed for default", () => {
    const plan = seedPlanOf([idea, tickets], "default");
    expect(plan.world).toBe(true);
    expect(plan.steps.map((step) => `${step.moduleId}:${step.label}`)).toEqual([
      "idea:seed",
      "tickets:seed",
    ]);
  });

  it("runs the states a state extends, from default down", () => {
    const plan = seedPlanOf([idea, tickets], "idea-commented");
    expect(plan.steps.map((step) => `${step.moduleId}:${step.label}`)).toEqual([
      "idea:seed",
      "tickets:seed",
      "idea:idea-published",
      "idea:idea-commented",
    ]);
  });

  it("refuses an unknown state and lists the known ones", () => {
    expect(() => seedPlanOf([idea], "nope")).toThrow(
      "Unknown seed state nope. Known states: empty, default, idea-published, idea-commented.",
    );
  });

  it("refuses badly named, duplicated, unknown and cyclic states", () => {
    const broken = moduleOf("tickets", {
      seed: defineSeed({
        states: [
          { name: "published", summary: "x", run: noop },
          { name: "tickets-a", summary: "x", extends: "tickets-b", run: noop },
          { name: "tickets-b", summary: "x", extends: "tickets-a", run: noop },
          { name: "tickets-c", summary: "x", extends: "missing", run: noop },
          { name: "tickets-d", summary: "x", extends: "empty", run: noop },
          { name: "idea-published", summary: "x", run: noop },
        ],
      }),
    });
    const issues = seedStateIssues([idea, broken]);
    expect(issues).toEqual(
      expect.arrayContaining([
        "Seed state published of module tickets must be tickets-<kebab-name>, e.g. tickets-published.",
        "Seed state tickets-c extends missing, which no module declares.",
        "Seed state tickets-d cannot extend empty: extend default or another state.",
        "Seed state idea-published is declared more than once.",
        "Seed state tickets-a extends itself through tickets-a → tickets-b.",
      ]),
    );
    expect(() => seedPlanOf([idea, broken], "default")).toThrow("Invalid seed states");
    expect(manifestIssues([idea, broken])).toContain(
      "Seed state tickets-c extends missing, which no module declares.",
    );
  });

  it("refuses a seed not made with defineSeed", () => {
    const raw = moduleOf("notes", { seed: untyped({ run: noop }) });
    expect(manifestIssues([raw]).join("\n")).toContain("defineSeed");
  });
});
