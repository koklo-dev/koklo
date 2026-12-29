import { describe, expect, it } from "vitest";
import { pageForKoklo } from "../src/ui/app/review-screen.tsx";

/** What the Review tells Koklo beside it (KO-505): the page's title and the ids of what it shows. */
const HOME = "Home";
const FUNCTIONAL = { id: "functional", title: "Functional" };

describe("the Review's page for Koklo (KO-505)", () => {
  it("names only the home on the home", () => {
    expect(
      pageForKoklo({
        home: HOME,
        deliverable: undefined,
        group: undefined,
        proposal: undefined,
        version: "0.1.0",
      }),
    ).toEqual({ title: HOME });
  });

  it("gives the deliverable, then the group, then the proposal, by their ids", () => {
    expect(
      pageForKoklo({
        home: HOME,
        deliverable: FUNCTIONAL,
        group: undefined,
        proposal: undefined,
        version: "0.1.0",
      }),
    ).toEqual({ title: "Functional", subject: { deliverable: "functional", version: "0.1.0" } });
    expect(
      pageForKoklo({
        home: HOME,
        deliverable: FUNCTIONAL,
        group: { id: "reservation", title: "Booking a slot" },
        proposal: undefined,
        version: "0.1.0",
      }),
    ).toEqual({
      title: "Booking a slot",
      subject: { deliverable: "functional", group: "reservation", version: "0.1.0" },
    });
    expect(
      pageForKoklo({
        home: HOME,
        deliverable: FUNCTIONAL,
        group: { id: "reservation", title: undefined },
        proposal: "F-016",
        version: "",
      }),
    ).toEqual({
      title: "F-016",
      subject: { deliverable: "functional", group: "reservation", proposal: "F-016" },
    });
  });
});
