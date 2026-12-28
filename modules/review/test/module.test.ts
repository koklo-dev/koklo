import {
  CORE_PERMISSIONS,
  clientSpace,
  createAccessPolicy,
  defineModule,
  defineReviewSummary,
  manifestIssues,
  productSpace,
  SHIPPED_SPACE_TEMPLATES,
} from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { cardStateOf, opensPage, REVIEW_DELIVERABLES, review, reviewOf } from "../koklo.module.ts";
import { overviewSpec } from "../src/operations/overview.ts";

/** The framing it requires, as a stand-in: the Review reads its deliverables. */
const framing = defineModule({
  id: "framing",
  name: "Framing",
  color: "#334155",
  spaces: ["product"],
  permissions: ["framing.read"],
  operations: [],
});

/** A deliverable module that takes part in the review, as Functional does. */
const data = (deliverable: "data" | "functional" = "data", summary = "data.reviewSummary") =>
  defineModule({
    id: "data",
    name: "Data",
    color: "#c2410c",
    spaces: ["product"],
    permissions: ["data.read"],
    operations: [
      defineReviewSummary({
        module: "data",
        permission: "data.read",
        run: async () => ({ version: null, toReview: 0, reviewed: 0, total: 0, proposedAt: null }),
      }),
    ],
    review: { deliverable, summary },
  });

const options = { corePermissions: CORE_PERMISSIONS, templates: SHIPPED_SPACE_TEMPLATES };

describe("the Review module (KO-501)", () => {
  it("is a valid manifest that needs the framing", () => {
    expect(manifestIssues([framing, review], options)).toEqual([]);
    expect(manifestIssues([framing, review], { ...options, enabled: ["review"] })).toEqual([
      "Module review requires framing, which is disabled.",
    ]);
  });

  it("puts its app on the project desktop, in blue, with the deliverables given by its screen", () => {
    const [app] = review.apps;
    expect(app).toMatchObject({
      id: "review",
      title: "review.app.title",
      subtitle: "review.app.subtitle",
      icon: "rate_review",
      color: "#2563eb",
      permission: "review.read",
      dynamicSidebar: true,
      pathInUrl: true,
      desktop: { page: "journey" },
    });
    expect(app?.routes.map((route) => route.path)).toEqual([
      "/",
      "/deliverable/$deliverable",
      "/deliverable/$deliverable/group/$group",
      "/deliverable/$deliverable/proposal/$proposal",
    ]);
    expect(app?.sidebar.map((item) => item.route)).toEqual(["/"]);
  });

  it("gives review.read to the agency's roles, never to the client side", () => {
    const policy = createAccessPolicy({ modules: [framing, review] });
    const holds = (template: { readonly id: string }, role: string) =>
      policy
        .rolePermissions({ scope: "space", template: template.id, role })
        .includes("review.read");
    const organization = (role: string) =>
      policy.rolePermissions({ scope: "organization", role }).includes("review.read");
    expect(organization("owner")).toBe(true);
    expect(organization("admin")).toBe(true);
    expect(holds(productSpace, "developer")).toBe(true);
    expect(holds(productSpace, "designer")).toBe(true);
    expect(holds(clientSpace, "client")).toBe(false);
    expect(holds(clientSpace, "viewer")).toBe(false);
    expect(productSpace.defaultModules).toContain("review");
  });

  it("declares review.overview as a read under review.read, which the API implements", () => {
    expect(overviewSpec).toMatchObject({
      id: "review.overview",
      permission: "review.read",
      effect: "read",
    });
    expect(review.operations).toEqual([]);
  });
});

describe("taking part in the review (Kit contract, KO-501)", () => {
  it("accepts a module that counts its proposals with defineReviewSummary", () => {
    expect(manifestIssues([data()], options)).toEqual([]);
  });

  it("refuses a review that names no operation of the module, or one not made for it", () => {
    expect(manifestIssues([data("data", "data.count")], options)).toEqual([
      "Module data takes part in the review with data.count, which is not one of its operations.",
    ]);
    const handmade = defineModule({
      ...data(),
      operations: [{ ...data().operations[0], effect: "write" as const, log: () => null }],
    });
    expect(manifestIssues([handmade], options)).toContain(
      "Operation data.reviewSummary counts the module's proposals for the review: declare it with defineReviewSummary({ module, permission, run }).",
    );
  });

  it("refuses Versions and two modules answering for one deliverable", () => {
    const versions = {
      ...data(),
      review: { deliverable: "versions", summary: "data.reviewSummary" },
    };
    expect(manifestIssues([versions as never], options).join("\n")).toMatch(/review/);
    const other = defineModule({
      ...data("data"),
      id: "data-two",
      permissions: ["data-two.read"],
      operations: [
        defineReviewSummary({
          module: "data-two",
          permission: "data-two.read",
          run: async () => ({
            version: null,
            toReview: 0,
            reviewed: 0,
            total: 0,
            proposedAt: null,
          }),
        }),
      ],
      review: { deliverable: "data", summary: "data-two.reviewSummary" },
    });
    expect(manifestIssues([data(), other], options)).toContain(
      "Modules data and data-two both take part in the review for the deliverable data.",
    );
  });
});

describe("the cards (boards FinRelecture, FinRelectureAccueilMilieu)", () => {
  const counts = (toReview: number, reviewed: number) => ({
    toReview,
    reviewed,
    total: toReview + reviewed,
    proposedAt: null,
    groups: null,
    acceptGroup: null,
    proposal: null,
    acceptProposal: null,
    dismissProposal: null,
  });

  it("lists the seven deliverables but Versions, and counts what waits outside what is set aside", () => {
    const { deliverables, toReview } = reviewOf({
      dismissed: new Set(["architecture", "data"]),
      counts: new Map([
        ["functional", counts(20, 8)],
        ["data", counts(4, 0)],
      ]),
    });
    expect(deliverables.map((line) => line.id)).toEqual([...REVIEW_DELIVERABLES]);
    expect(REVIEW_DELIVERABLES).not.toContain("versions");
    expect(toReview).toBe(20);
    expect(deliverables[0]).toEqual({
      id: "functional",
      takesPart: true,
      dismissed: false,
      ...counts(20, 8),
    });
    expect(deliverables[2]).toMatchObject({
      id: "architecture",
      takesPart: false,
      dismissed: true,
    });
  });

  it("says to review, all reviewed, nothing, or set aside, and opens only what takes part", () => {
    const line = (takesPart: boolean, dismissed: boolean, toReview: number, total: number) => ({
      takesPart,
      dismissed,
      toReview,
      total,
    });
    expect(cardStateOf(line(true, false, 20, 28))).toBe("to_review");
    expect(cardStateOf(line(true, false, 0, 28))).toBe("reviewed");
    expect(cardStateOf(line(true, false, 0, 0))).toBe("nothing");
    expect(cardStateOf(line(false, true, 0, 0))).toBe("dismissed");
    expect(cardStateOf(line(true, true, 3, 3))).toBe("dismissed");
    expect(opensPage(line(true, false, 0, 0))).toBe(true);
    expect(opensPage(line(false, false, 0, 0))).toBe(false);
    expect(opensPage(line(true, true, 0, 0))).toBe(false);
  });
});
