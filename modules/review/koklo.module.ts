import { defineApp, defineModule } from "@koklo/kit";

export {
  type CardState,
  type Counts,
  cardStateOf,
  opensPage,
  REVIEW_DELIVERABLES,
  type ReviewFacts,
  reviewOf,
} from "./src/domain/cards.ts";
export { reviewMessages } from "./src/messages.ts";
export { overviewSpec, type ReviewLine, type ReviewOverview } from "./src/operations/overview.ts";

/** One screen for every route, so the window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/review-screen.tsx");

/**
 * The Review module (KO-501): one place lists what Koklo proposed that waits for the team, one card per deliverable of
 * the framing folder, so nothing is frozen without being read. A deliverable takes part when its module declares
 * `review` (the Functional spec, with `functional.reviewSummary`); `review.overview` asks those modules for their counts,
 * so the API implements it. A preview module, off unless `KOKLO_PREVIEW_MODULES` lists it.
 */
export const review = defineModule({
  id: "review",
  name: "Review",
  color: "#2563eb",
  spaces: ["product"],
  // The agency's roles (Owner, Admin, Developer, Designer); the client side reads none of it (space templates).
  permissions: ["review.read"],
  // The deliverables and where each one stands for the version come from the framing.
  requires: ["framing"],
  operations: [],
  apps: [
    defineApp({
      id: "review",
      title: "review.app.title",
      subtitle: "review.app.subtitle",
      icon: "rate_review",
      color: "#2563eb",
      permission: "review.read",
      // A deliverable, one of its groups (KO-502), one proposal (KO-503).
      routes: [
        { path: "/", load: screen },
        { path: "/deliverable/$deliverable", load: screen },
        { path: "/deliverable/$deliverable/group/$group", load: screen },
        { path: "/deliverable/$deliverable/proposal/$proposal", load: screen },
      ],
      sidebar: [{ id: "home", label: "review.sidebar.home", icon: "home", route: "/" }],
      // The deliverables, with their counts (then a deliverable's groups), are given by the screen.
      dynamicSidebar: true,
      pathInUrl: true,
      desktop: { page: "journey", order: 3 },
    }),
  ],
});
