/**
 * The roles and space templates shipped with Koklo (ADR 0006). Templates for other business areas (sales, finance)
 * will come with the modules that need them.
 */
import { defineSpaceTemplate, type RoleDefinition } from "./space.ts";

/**
 * Permissions of the core itself (no module owns them). They are never limited by the modules enabled in a space:
 * the core is always there.
 */
export const CORE_PERMISSIONS = [
  "organization.manage",
  "organization.delete",
  /** Export everything the organization holds (KO-027): its Owner only. */
  "organization.export",
  /** Erase a member's account and personal data (KO-027): its Owner only. */
  "organization.erase",
  /** Seeing the organizations one belongs to and picking the active one (KO-102): every member, whatever the role. */
  "team.read",
  /** Seeing who is in the organization, the people who work in the spaces one reaches: not the client side. */
  "team.members",
  /** Changing a member's role and removing a member (KO-301): the organization's Owner and Admin. */
  "team.manage",
  "space.read",
  "space.manage",
  "project.read",
  "project.write",
  "project.manage",
  /** Creating a project (KO-106): the organization's Owner and Admin; roles held inside a space never have it. */
  "projects.create",
  /**
   * Pausing and unplugging any agent of the team (KO-909): the organization's Owner and Admin. An agent is a personal
   * token, the core's own data, whatever modules are on; anyone pauses or unplugs her own.
   */
  "agents.manage",
] as const;

/** The space template whose roles are the client's: the only ones that may hold a module's `clientOnly` permissions. */
export const CLIENT_TEMPLATE_ID = "client";

/** Roles held on the organization: they reach every space and every project of it. */
export const ORGANIZATION_ROLES = [
  { id: "owner", name: "kit.role.owner", permissions: ["*"] },
  {
    id: "admin",
    name: "kit.role.admin",
    permissions: ["*"],
    except: ["organization.delete", "organization.export", "organization.erase"],
  },
] as const satisfies readonly RoleDefinition[];

/**
 * A role held inside a space never acts on the organization itself, nor pauses or unplugs another person's agent
 * (`agents.manage`, KO-909).
 */
const INSIDE_SPACE = ["organization.*", "team.manage", "agents.manage"] as const;

/**
 * The Designer takes tickets with their agent but neither manages the sprints, marks a version as being built (KO-902)
 * nor merges code (board FinEquipeRoles).
 */
const DESIGNER_NOT_CODE = [
  "tickets.manage",
  "versions.build",
  "versions.merge",
  // Opening the acceptance campaign, recording its results and sending the report (sprint 10, KO-1001).
  "acceptance.manage",
  // Telling Koklo about a deployment, and making a failed go-live's ticket (sprint 11, KO-1102).
  "delivery.report",
] as const;

/** Versions are created, renumbered and deleted by the Owner and Admin only (ADR 0003). */
const OWNER_AND_ADMIN_VERSIONS = ["versions.manage"] as const;

/** The client side is told no version number (ADR 0003): what it signs comes with `versions.validate`, in sprint 6. */
const AGENCY_VERSIONS = ["versions.read"] as const;

/** The framing is the agency's preparation, made of versions: the client side reads none of it. */
const AGENCY_FRAMING = ["framing.*"] as const;

/** The Review is where the agency decides on what Koklo proposed (KO-501): the client side reads none of it. */
const AGENCY_REVIEW = ["review.*"] as const;

/**
 * The team's documents built on the deliverable engine (KO-1307): the client reads only their plain-language summary and
 * a read-only view of them (`<module>.clientRead`, once a version holding them frozen is handed to her), never the
 * working document with Koklo's proposals and the review.
 */
const AGENCY_DELIVERABLES = ["data.read", "technical.read", "architecture.read"] as const;

/**
 * Tickets are how the agency builds (sprint 9): the client follows the construction in her `Avancement`
 * (`tickets.clientRead`, KO-912), never the tickets, the people or the agents.
 */
const AGENCY_TICKETS = ["tickets.read", "tickets.manage"] as const;

/**
 * The acceptance is how the agency tries a built version (sprint 10): the client plays her own trials and signs the
 * report with her own verbs (`acceptance.clientRead`, `acceptance.clientTry`, `acceptance.sign`, KO-1001), never the
 * team's campaign, its scenarios or its classification.
 */
const AGENCY_ACCEPTANCE = ["acceptance.read", "acceptance.manage", "acceptance.comment"] as const;

/**
 * Delivery is how the agency follows a version to production (sprint 11): the client reads her own `Votre site`
 * (`delivery.clientRead`, KO-1107), never the environments, the runs or the pull requests.
 */
const AGENCY_DELIVERY = ["delivery.read", "delivery.report"] as const;

/** The project's journal is the agency's record of who did what (KO-1109): the client side reads none of it. */
const AGENCY_JOURNAL = ["journal.read"] as const;

/** Her trials and her signature (sprint 10): the client plays and signs; a viewer of her company only reads. */
const CLIENT_ACCEPTANCE = ["acceptance.clientTry", "acceptance.sign"] as const;

/** Freezing a deliverable for a version, or setting it aside, is for the Owner, the Admin and the Developer (KO-402). */
const DESIGNER_NOT_FRAMING = ["framing.manage"] as const;

/** Freezing the idea starts the framing: the Designer writes the idea but does not publish it (KO-203). */
const DESIGNER_NOT = ["idea.publish"] as const;

/** The team that builds: idea, framing, mockups, tickets, delivery. */
export const productSpace = defineSpaceTemplate({
  id: "product",
  name: "kit.space.product",
  roles: [
    {
      id: "developer",
      name: "kit.role.developer",
      permissions: ["*"],
      except: [
        ...INSIDE_SPACE,
        "space.manage",
        "project.manage",
        "projects.create",
        ...OWNER_AND_ADMIN_VERSIONS,
      ],
    },
    {
      id: "designer",
      name: "kit.role.designer",
      permissions: ["*"],
      except: [
        ...INSIDE_SPACE,
        "space.manage",
        "project.manage",
        "projects.create",
        ...DESIGNER_NOT,
        ...DESIGNER_NOT_CODE,
        ...DESIGNER_NOT_FRAMING,
        ...OWNER_AND_ADMIN_VERSIONS,
      ],
    },
  ],
  defaultModules: [
    "idea",
    "framing",
    "functional",
    "review",
    "design",
    "mockups",
    // The Data app (KO-1304): without it in the space, no role would hold data.read and data.write.
    "data",
    // The Technical app (KO-1308), likewise for technical.read and technical.write.
    "technical",
    // The Architecture app (KO-1310), likewise for architecture.read and architecture.write.
    "architecture",
    "tickets",
    // The Acceptance app (KO-1001), likewise for acceptance.read and acceptance.manage.
    "acceptance",
    // The Delivery app (KO-1101), likewise for delivery.read and delivery.report.
    "delivery",
    // The Journal app (KO-1109), likewise for journal.read.
    "journal",
    "versions",
    "project-info",
  ],
});

/**
 * A client company (or, in an SME, the business department): what was requested, what to validate, what to try.
 * Modules name the client's actions with the verbs below (`idea.comment`, `versions.validate`).
 */
export const clientSpace = defineSpaceTemplate({
  id: CLIENT_TEMPLATE_ID,
  name: "kit.space.client",
  roles: [
    {
      id: "client",
      name: "kit.role.client",
      permissions: ["*.read", "*.clientRead", "*.comment", "*.validate", ...CLIENT_ACCEPTANCE],
      except: [
        ...INSIDE_SPACE,
        ...AGENCY_VERSIONS,
        ...AGENCY_FRAMING,
        ...AGENCY_REVIEW,
        ...AGENCY_DELIVERABLES,
        ...AGENCY_TICKETS,
        ...AGENCY_ACCEPTANCE,
        ...AGENCY_DELIVERY,
        ...AGENCY_JOURNAL,
      ],
    },
    {
      id: "viewer",
      name: "kit.role.viewer",
      permissions: ["*.read", "*.clientRead"],
      except: [
        ...INSIDE_SPACE,
        ...AGENCY_VERSIONS,
        ...AGENCY_FRAMING,
        ...AGENCY_REVIEW,
        ...AGENCY_DELIVERABLES,
        ...AGENCY_TICKETS,
        ...AGENCY_ACCEPTANCE,
        ...AGENCY_DELIVERY,
        ...AGENCY_JOURNAL,
      ],
    },
  ],
  // The Design's "La charte", which she validates before the first screen is drawn (KO-703); the summary of the Data
  // she reads for information (KO-1307), of the technique (KO-1308) and of the architecture (KO-1310).
  defaultModules: [
    "idea",
    "functional",
    "design",
    "data",
    "technical",
    "architecture",
    "versions",
    // Her `Avancement` (`tickets.clientRead`, KO-912), held by her space since KO-913.
    "tickets",
    // Her trials and her signature of the acceptance report (KO-1001, played from KO-1005).
    "acceptance",
    // Her `Votre site` (`delivery.clientRead`, KO-1107).
    "delivery",
    "project-info",
  ],
});

export const SHIPPED_SPACE_TEMPLATES = [productSpace, clientSpace] as const;
