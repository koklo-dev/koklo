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
  deleteSpec,
  elementsSpec,
  firstNameOf,
  getSpec,
  markAcceptanceSpec,
  markBuildingSpec,
  numberRefusal,
  remindRefusal,
  remindSpec,
  stepsOf,
  submitSpec,
  updateSpec,
  versionNumberOf,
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
    expect(versions.permissions).toEqual([
      "versions.read",
      "versions.manage",
      "versions.validate",
      "versions.build",
    ]);
    // Signing is the client's (KO-605): the client template's roles get it, the team's never.
    expect(versions.clientOnly).toEqual(["versions.validate"]);
  });

  it("reads with versions.read; submits and reminds with versions.manage, both irreversible", () => {
    expect([getSpec.effect, getSpec.permission]).toEqual(["read", "versions.read"]);
    expect([submitSpec.effect, submitSpec.permission]).toEqual(["irreversible", "versions.manage"]);
    expect([remindSpec.effect, remindSpec.permission]).toEqual(["irreversible", "versions.manage"]);
  });

  it("marks a signed version as being built with versions.build, logged only when it moved (KO-902)", () => {
    expect([markBuildingSpec.effect, markBuildingSpec.permission]).toEqual([
      "write",
      "versions.build",
    ]);
    expect(
      markBuildingSpec.log({ output: { version: "0.1.0", state: "construction", changed: true } }),
    ).toEqual({ key: "versions.log.building", params: { version: "0.1.0" } });
    expect(
      markBuildingSpec.log({ output: { version: "0.1.0", state: "construction", changed: false } }),
    ).toBeNull();
  });

  it("moves a built version to acceptance with versions.build, logged only when it moved (KO-1002)", () => {
    expect([markAcceptanceSpec.effect, markAcceptanceSpec.permission]).toEqual([
      "write",
      "versions.build",
    ]);
    expect(
      markAcceptanceSpec.log({ output: { version: "0.1.0", state: "acceptance", changed: true } }),
    ).toEqual({ key: "versions.log.acceptance", params: { version: "0.1.0" } });
    expect(
      markAcceptanceSpec.log({ output: { version: "0.1.0", state: "delivered", changed: false } }),
    ).toBeNull();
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

describe("a version's elements, changing and deleting a version (KO-602)", () => {
  it("reads the elements with versions.read; changes with versions.manage; deletes for good", () => {
    expect([elementsSpec.effect, elementsSpec.permission]).toEqual(["read", "versions.read"]);
    expect([updateSpec.effect, updateSpec.permission]).toEqual(["write", "versions.manage"]);
    expect([deleteSpec.effect, deleteSpec.permission]).toEqual(["irreversible", "versions.manage"]);
  });

  it("asks where the elements go when deleting, null for Plus tard, and folds the goal to one line", () => {
    expect(() => deleteSpec.input.parse({ projectId: PROJECT, version: "0.3.0" })).toThrow();
    expect(deleteSpec.input.parse({ projectId: PROJECT, version: "0.3.0", moveTo: null })).toEqual({
      projectId: PROJECT,
      version: "0.3.0",
      moveTo: null,
    });
    expect(
      updateSpec.input.parse({ projectId: PROJECT, version: "0.3.0", goal: " Payer\n en  ligne " })
        .goal,
    ).toBe("Payer en ligne");
    expect(() =>
      updateSpec.input.parse({ projectId: PROJECT, version: "0.3.0", state: "ideas" }),
    ).toThrow();
    expect(elementsSpec.input.parse({ projectId: PROJECT, version: null }).version).toBeNull();
  });

  it("logs the change and where a deleted version's elements went", () => {
    const changed = { version: "0.4.0", title: "", goal: "", state: "framing" as const };
    expect(updateSpec.log({ output: changed })).toMatchObject({ key: "versions.log.updated" });
    expect(deleteSpec.log({ output: { version: "0.3.0", movedTo: null, moved: 1 } })).toMatchObject(
      { key: "versions.log.deletedLater", params: { version: "0.3.0", count: 1 } },
    );
    expect(
      deleteSpec.log({ output: { version: "0.3.0", movedTo: "0.2.0", moved: 2 } }),
    ).toMatchObject({ key: "versions.log.deleted", params: { to: "0.2.0", count: 2 } });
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

describe("the number of a new version (KO-601)", () => {
  it("reads v0.4.0 or 0.4.0, and nothing else", () => {
    expect(versionNumberOf("v0.4.0")).toBe("0.4.0");
    expect(versionNumberOf(" 1.10.2 ")).toBe("1.10.2");
    for (const typed of ["0.4", "v0.04.0", "version 1", "", "0.4.0-beta"]) {
      expect(versionNumberOf(typed)).toBeUndefined();
    }
  });

  it("refuses a number the project already has, or one that is not a number", () => {
    const taken = ["0.1.0", "0.2.0"];
    expect(numberRefusal("v0.2.0", taken)).toEqual({ reason: "taken", version: "0.2.0" });
    expect(numberRefusal("0.3", taken)).toEqual({ reason: "invalid" });
    expect(numberRefusal("v0.3.0", taken)).toBeNull();
  });

  it("opens on the current version, with Toutes les versions, any version and Plus tard routed", () => {
    const [app] = versions.apps;
    expect(app?.start).toBe("/");
    expect(app?.routes.map((route) => route.path)).toEqual([
      "/",
      "/all",
      "/version/$version",
      "/version/$version/changes",
      "/version/$version/changes/$deliverable/$element",
      "/later",
    ]);
    expect(app?.sidebar).toEqual([
      { id: "all", label: "versions.sidebar.all", icon: "stacks", route: "/all" },
    ]);
  });
});
