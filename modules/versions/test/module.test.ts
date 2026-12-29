import {
  CORE_PERMISSIONS,
  defineModule,
  manifestIssues,
  SHIPPED_SPACE_TEMPLATES,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import {
  beforeSubmission,
  blockersOf,
  dayIn,
  firstNameOf,
  getSpec,
  remindRefusal,
  remindSpec,
  stepsOf,
  submitSpec,
  versions,
  withClient,
} from "../koklo.module.ts";

/** The framing it requires, as a stand-in: Versions submits its frozen deliverables. */
const framing = defineModule({
  id: "framing",
  name: "Framing",
  color: "#334155",
  spaces: ["product"],
  permissions: ["framing.read"],
  operations: [],
});

const options = { corePermissions: CORE_PERMISSIONS, templates: SHIPPED_SPACE_TEMPLATES };
const PROJECT = "7d4a3c1e-1c55-4b0e-9a7e-2f1b2c3d4e5f";

describe("the Versions module (KO-506)", () => {
  it("is a valid manifest that needs the framing", () => {
    expect(manifestIssues([framing, versions], options)).toEqual([]);
    expect(manifestIssues([framing, versions], { ...options, enabled: ["versions"] })).toEqual([
      "Module versions requires framing, which is disabled.",
    ]);
  });

  it("puts its red tag app on the project desktop, its sidebar given by the screen", () => {
    const [app] = versions.apps;
    expect(app).toMatchObject({
      id: "versions",
      title: "versions.app.title",
      subtitle: "versions.app.subtitle",
      icon: "sell",
      permission: "versions.read",
      dynamicSidebar: true,
      desktop: { page: "journey", order: 4 },
    });
    expect(versions.permissions).toEqual(["versions.read", "versions.manage"]);
  });

  it("reads with versions.read; submits and reminds with versions.manage, both irreversible", () => {
    expect([getSpec.effect, getSpec.permission]).toEqual(["read", "versions.read"]);
    expect([submitSpec.effect, submitSpec.permission]).toEqual(["irreversible", "versions.manage"]);
    expect([remindSpec.effect, remindSpec.permission]).toEqual(["irreversible", "versions.manage"]);
  });

  it("keeps the note's paragraphs and drops the other control characters", () => {
    const parsed = submitSpec.input.parse({
      projectId: PROJECT,
      note: " Bonjour\u0007 Marie,\n\tà vous. ",
    });
    expect(parsed.note).toBe("Bonjour Marie,\nà vous.");
    expect(submitSpec.input.parse({ projectId: PROJECT }).note).toBe("");
    expect(() => submitSpec.input.parse({ projectId: PROJECT, note: "x".repeat(2001) })).toThrow();
  });

  it("logs the version submitted and the reminder", () => {
    const output = { version: "0.1.0", state: "with_client" as const, at: "2027-02-07T09:30:00Z" };
    expect(submitSpec.log({ output })).toMatchObject({ key: "versions.log.submitted" });
    expect(remindSpec.log({ output })).toMatchObject({ key: "versions.log.reminded" });
  });
});

describe("the version's steps", () => {
  it("marks framing current while framing, validation while with the client", () => {
    expect(stepsOf("framing").map((step) => step.state)).toEqual([
      "current",
      "todo",
      "todo",
      "todo",
      "todo",
    ]);
    expect(stepsOf("with_client").map((step) => step.state)).toEqual([
      "done",
      "current",
      "todo",
      "todo",
      "todo",
    ]);
  });

  it("frames again after a change request, builds once validated, has every step done once delivered", () => {
    expect(stepsOf("changes_requested")[0]?.state).toBe("current");
    expect(stepsOf("validated")[2]?.state).toBe("current");
    expect(stepsOf("acceptance")[3]?.state).toBe("current");
    expect(stepsOf("delivered").every((step) => step.state === "done")).toBe(true);
  });

  it("tells a version still to submit from one with the client", () => {
    expect(
      ["ideas", "framing", "changes_requested"].every((s) => beforeSubmission(s as never)),
    ).toBe(true);
    expect(beforeSubmission("with_client")).toBe(false);
    expect(withClient("with_client")).toBe(true);
    expect(withClient("validated")).toBe(false);
  });
});

describe("what keeps a version from being submitted", () => {
  const ready = {
    state: "framing",
    functionalFrozen: true,
    toReview: 0,
    reviewHidden: false,
    hasClient: true,
  } as const;

  it("is nothing once the Functional spec is frozen, nothing waits in the Review and a client has an account", () => {
    expect(blockersOf(ready)).toEqual([]);
  });

  it("names each reason, in the page's order", () => {
    expect(
      blockersOf({ ...ready, functionalFrozen: false, toReview: 3, hasClient: false }),
    ).toEqual(["notFrozen", "toReview", "noClient"]);
    expect(blockersOf({ ...ready, hasClient: false })).toEqual(["noClient"]);
    expect(blockersOf({ ...ready, toReview: 1, reviewHidden: true })).toEqual([
      "toReview",
      "reviewHidden",
    ]);
  });

  it("is the submission itself once the client has it", () => {
    expect(blockersOf({ ...ready, state: "with_client" })).toEqual(["submitted"]);
    expect(blockersOf({ ...ready, state: "validated", functionalFrozen: false })).toEqual([
      "submitted",
    ]);
  });
});

describe("reminding the client, once a day", () => {
  const zone = "Africa/Lome";
  const at = (iso: string) => new Date(iso);

  it("refuses on the day of the submission, then allows the next day", () => {
    const last = { submittedAt: at("2027-02-07T09:30:00Z"), remindedAt: null };
    expect(remindRefusal(last, at("2027-02-07T18:00:00Z"), zone)).toBe("submittedToday");
    expect(remindRefusal(last, at("2027-02-08T08:00:00Z"), zone)).toBeNull();
  });

  it("refuses a second reminder on the same day", () => {
    const last = {
      submittedAt: at("2027-02-07T09:30:00Z"),
      remindedAt: at("2027-02-09T08:00:00Z"),
    };
    expect(remindRefusal(last, at("2027-02-09T20:00:00Z"), zone)).toBe("remindedToday");
    expect(remindRefusal(last, at("2027-02-10T00:30:00Z"), zone)).toBeNull();
  });

  it("counts days in the person's time zone", () => {
    expect(dayIn(at("2027-02-07T23:30:00Z"), "Africa/Lome")).toBe("2027-02-07");
    expect(dayIn(at("2027-02-07T23:30:00Z"), "Europe/Paris")).toBe("2027-02-08");
    const last = { submittedAt: at("2027-02-07T23:30:00Z"), remindedAt: null };
    expect(remindRefusal(last, at("2027-02-08T08:00:00Z"), "Europe/Paris")).toBe("submittedToday");
    expect(remindRefusal(last, at("2027-02-08T08:00:00Z"), "Africa/Lome")).toBeNull();
  });

  it("calls the client by her first name", () => {
    expect(firstNameOf("  Marie Lefèvre ")).toBe("Marie");
    expect(firstNameOf("")).toBe("");
  });
});
