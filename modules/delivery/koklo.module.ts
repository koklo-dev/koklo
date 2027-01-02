import { defineApp, defineModule, defineWidget, z } from "@koklo/kit";
import { deliveryDeployments, deliveryPullRequests, deliverySettings } from "./src/db/tables.ts";
import { readClientSite } from "./src/operations/client-site.ts";
import { createFailureTicket } from "./src/operations/failure-ticket.ts";
import { readGoLive } from "./src/operations/go-live.ts";
import { readHistory } from "./src/operations/history.ts";
import { readOverview } from "./src/operations/overview.ts";
import { reportDeployment } from "./src/operations/report.ts";
import { privacy } from "./src/privacy.ts";

export {
  DEPLOYMENT_SOURCES,
  type DeploymentFailure,
  HEALTH_STATES,
  type HealthState,
} from "./src/db/tables.ts";
export {
  DEFAULT_ENVIRONMENTS,
  type Environment,
  environmentOfRun,
  environmentsOf,
  goLiveEnvironment,
  triggerOf,
  versionOfTag,
} from "./src/domain/environments.ts";
export { failureOf, maskSecrets } from "./src/domain/failure.ts";
export {
  deploymentStateOf,
  isDeploymentWorkflow,
  releaseVersionOf,
  VERSION_CHECK,
} from "./src/domain/github.ts";
export { GO_LIVE_STATES, type GoLiveState, goLiveOf, STEP_IDS } from "./src/domain/go-live.ts";
export {
  checkAddress,
  HEALTH_ATTEMPTS,
  HEALTH_INTERVAL_MS,
  type HealthPorts,
  isPrivateIp,
  isPublicHost,
} from "./src/domain/health.ts";
export { deliveryMessages, message as deliveryMessage } from "./src/messages.ts";
export type { ClientSiteRead } from "./src/operations/client-site.ts";
export {
  applyDeliveryEvent,
  type DeliveryEvent,
  type DeliveryOutcome,
  type PullRequestFact,
  recordFailure,
  recordHealth,
  type WorkflowRunFact,
} from "./src/operations/github.ts";
export type { GoLiveRead } from "./src/operations/go-live.ts";
export type { HistoryRead } from "./src/operations/history.ts";
export type { OverviewRead } from "./src/operations/overview.ts";

/** The app's id: the desktop, the Acceptance and Koklo open it. */
export const DELIVERY_APP = "delivery";
/** The app's look: teal, the cloud that went up (the dock of boards FinLivraison*). */
export const DELIVERY_COLOR = "#0d9488";
export const DELIVERY_ICON = "cloud_done";

/** One screen for every route, so the window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/delivery-screen.tsx");
/** Her `Votre site` (KO-1107): one screen for the site and its news. */
const clientScreen = () => import("./src/ui/client/site-screen.tsx");

/**
 * The Delivery module (sprint 11, KO-1101): a signed and tried version goes live, and Koklo follows it on GitHub without
 * ever deploying, merging nor tagging. It lists the environments of the Technical deliverable (else Test and
 * Production) with what is online on each, records the runs of the deployment workflows (KO-1102), walks a version's
 * go-live in six steps (KO-1104), checks the site answers before it says the version is live (KO-1105), reads the log of
 * a failed run (KO-1106), and gives the client her `Votre site` (KO-1107). Work tracking, in the module's tables. A
 * preview module, off unless `KOKLO_PREVIEW_MODULES` lists it (with `versions`, `tickets` and `acceptance`).
 */
export const delivery = defineModule({
  id: "delivery",
  name: "Delivery",
  color: DELIVERY_COLOR,
  spaces: ["product", "client"],
  // Read: the agency's roles. Report (a deployment another CI or an agent tells, a failure's ticket): not the Designer
  // (the product space's `DESIGNER_NOT_CODE`). The client reads her own `Votre site` only.
  permissions: ["delivery.read", "delivery.report", "delivery.clientRead"],
  clientOnly: ["delivery.clientRead"],
  // A version goes live once signed (Versions) and accepted (Acceptance), built with its Tickets.
  requires: ["versions", "tickets", "acceptance"],
  operations: [
    readOverview,
    readGoLive,
    readHistory,
    reportDeployment,
    createFailureTicket,
    readClientSite,
  ],
  events: {
    // Something of the delivery changed (a run, a pull request, a check, the site check): only its queries read again.
    "delivery.changed": z.object({}),
  },
  tables: [deliveryDeployments, deliveryPullRequests, deliverySettings],
  migrations: new URL("./src/db/migrations/", import.meta.url),
  privacy,
  widgets: [
    // The desktop's "Environnements" card (board FinBureauEnLigne): what is online where, followed from GitHub.
    defineWidget({
      id: "environments",
      title: "delivery.widget.title",
      icon: DELIVERY_ICON,
      sizes: ["medium"],
      permissions: ["delivery.read"],
      emptyState: {
        message: "delivery.widget.empty",
        action: { label: "delivery.widget.open", route: "/" },
      },
      desktop: { page: "journey", order: 8 },
      load: () => import("./src/ui/widget/environments-card.tsx"),
    }),
  ],
  apps: [
    defineApp({
      id: DELIVERY_APP,
      title: "delivery.app.title",
      subtitle: "delivery.app.subtitle",
      icon: DELIVERY_ICON,
      color: DELIVERY_COLOR,
      permission: "delivery.read",
      routes: [
        { path: "/", load: screen },
        { path: "/history", load: screen },
        { path: "/wiring", load: screen },
        { path: "/go-live/$version", load: screen },
      ],
      start: "/",
      // The versions on their way to production, with where each one is, come from the screen.
      sidebar: [],
      dynamicSidebar: true,
      pathInUrl: true,
      // The project's journey, after Acceptance (the dock of boards FinLivraison*).
      desktop: { page: "journey", order: 7 },
      // Her `Votre site` (KO-1107, boards FinMarieSite*): it takes the place of the client desktop's coming-up app of
      // the same id.
      client: {
        title: "delivery.client.title",
        subtitle: "delivery.client.stage",
        icon: "language",
        color: DELIVERY_COLOR,
        permission: "delivery.clientRead",
        order: 40,
        stage: "delivery",
        waiting: {
          purpose: "delivery.client.purpose",
          need: "delivery.client.need",
          stage: "delivery.client.stage",
        },
        routes: [
          { path: "/", load: clientScreen },
          { path: "/news", load: clientScreen },
        ],
        sidebar: [
          { id: "site", label: "delivery.client.site", icon: "language", route: "/" },
          { id: "news", label: "delivery.client.news", icon: "new_releases", route: "/news" },
        ],
      },
    }),
  ],
});
