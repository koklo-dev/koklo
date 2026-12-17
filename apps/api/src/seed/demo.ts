import type { Role } from "@koklo/contract";
import {
  coreNotifications,
  coreRoleGrants,
  coreShares,
  type Executor,
  githubInstallations,
  members,
  organizations,
  projectSync,
  projects,
  users,
} from "@koklo/db";
import {
  clientSpace,
  type DemoPerson,
  type DemoPersonKey,
  kitMessages,
  type MessageRef,
  messagesOf,
  productSpace,
  type SeedWorld,
} from "@koklo/kit";
import { createSpace, LEGACY_ROLES } from "../spaces.ts";

/**
 * The demo world of the mockups (KO-016): Atelier Lumière, a small web agency, builds a booking portal for the hair
 * salon Salon Lumière. Every id is fixed, so a board state is the same from one seed to the next (KO-014).
 */
export const DEMO_ORGANIZATION = {
  id: "demo-atelier-lumiere",
  name: "Atelier Lumière",
  slug: "atelier-lumiere",
  // An agency in Lomé (ADR 0007), copied from Awa's confirmed values when she created it.
  defaultLocale: "fr-FR",
  defaultTimeZone: "Africa/Lome",
  // The mark of the boards: the theme's ink, in light and dark.
  logoColor: "#16141f",
} as const;

/**
 * The second organization of Awa's sign-in pick (FinConnexionRetour): Studio Nord, where she was invited as a
 * developer, with one project of its own.
 */
export const DEMO_STUDIO_NORD = {
  id: "demo-studio-nord",
  name: "Studio Nord",
  slug: "studio-nord",
  defaultLocale: "fr-FR",
  defaultTimeZone: "Europe/Paris",
  logoColor: "#0e7490",
  space: "0d1e0000-0000-4000-8000-000000000003",
  project: {
    id: "0d1e0000-0000-4000-8000-000000000013",
    name: "Refonte du site",
    repoOwner: "studio-nord",
    repoName: "refonte-site",
  },
} as const;

/** The GitHub App installation of Atelier Lumière, whose token expired this morning (FinOrg, FinOrgNotifications). */
export const DEMO_GITHUB_INSTALLATION = {
  installationId: 4_242_001,
  accountLogin: "atelier-lumiere",
} as const;

export const DEMO_CLIENT_COMPANY = "Salon Lumière";

export type DemoPersonSeed = DemoPerson & {
  /** The role held in the organization (`members.role`), turned into a scoped grant like an invitation would. */
  readonly role: Role;
  /** Confirmed at onboarding (KO-110); null: not yet, the organization's defaults apply (KO-022). */
  readonly locale: string | null;
  readonly timeZone: string | null;
};

export const DEMO_PEOPLE_SEED: Readonly<Record<DemoPersonKey, DemoPersonSeed>> = {
  awa: {
    id: "demo-awa",
    name: "Awa Diallo",
    email: "awa.diallo@atelier-lumiere.test",
    role: "owner",
    locale: "fr-FR",
    timeZone: "Africa/Lome",
  },
  moussa: {
    id: "demo-moussa",
    name: "Moussa Keita",
    email: "moussa.keita@atelier-lumiere.test",
    role: "dev",
    // The developer in Canada: English, Toronto time.
    locale: "en-CA",
    timeZone: "America/Toronto",
  },
  karim: {
    id: "demo-karim",
    name: "Karim Haddad",
    email: "karim.haddad@atelier-lumiere.test",
    role: "dev",
    locale: "fr-FR",
    timeZone: "Africa/Lome",
  },
  lea: {
    id: "demo-lea",
    name: "Léa Martin",
    email: "lea.martin@atelier-lumiere.test",
    role: "designer",
    // Has not confirmed yet: she reads Koklo in the organization's language, on Lomé time.
    locale: null,
    timeZone: null,
  },
  marie: {
    id: "demo-marie",
    name: "Marie Lefèvre",
    email: "marie.lefevre@salon-lumiere.test",
    role: "client",
    // The client in Lyon.
    locale: "fr-FR",
    timeZone: "Europe/Paris",
  },
};

export const DEMO_SPACES = {
  product: "0d1e0000-0000-4000-8000-000000000001",
  client: "0d1e0000-0000-4000-8000-000000000002",
} as const;

export const DEMO_PROJECT = {
  id: "0d1e0000-0000-4000-8000-000000000010",
  name: "Portail de réservation",
  repoOwner: "atelier-lumiere",
  repoName: "portail-reservation",
} as const;

/**
 * The organization's three projects, as FinOrg shows them: the booking portal (shared with Salon Lumière), the loyalty
 * application and the showcase site.
 */
export const DEMO_PROJECTS = [
  DEMO_PROJECT,
  {
    id: "0d1e0000-0000-4000-8000-000000000011",
    name: "Application fidélité",
    repoOwner: "atelier-lumiere",
    repoName: "application-fidelite",
  },
  {
    id: "0d1e0000-0000-4000-8000-000000000012",
    name: "Site vitrine",
    repoOwner: "atelier-lumiere",
    repoName: "site-vitrine",
  },
] as const;

const person = ({ id, name, email }: DemoPersonSeed): DemoPerson => ({ id, name, email });

const PEOPLE = Object.values(DEMO_PEOPLE_SEED);

/** The organization, its two spaces (Product, led by its creator, and Salon Lumière's Client space) and members. */
async function seedOrganization(db: Executor, organizationId: string): Promise<void> {
  await db.insert(users).values(
    PEOPLE.map(({ id, name, email, locale, timeZone }) => ({
      id,
      name,
      email,
      emailVerified: true,
      locale,
      timeZone,
    })),
  );
  await db.insert(organizations).values(DEMO_ORGANIZATION);
  const leadId = DEMO_PEOPLE_SEED.awa.id;
  await createSpace(db, {
    id: DEMO_SPACES.product,
    organizationId,
    template: productSpace,
    leadId,
  });
  await createSpace(db, {
    id: DEMO_SPACES.client,
    organizationId,
    template: clientSpace,
    leadId,
    name: DEMO_CLIENT_COMPANY,
  });
  await db.insert(members).values(
    PEOPLE.map((member) => ({
      id: `demo-member-${member.id.replace(/^demo-/, "")}`,
      organizationId,
      userId: member.id,
      role: member.role,
      // Awa opened it yesterday: the pick lists it first, "ouvert hier" (FinConnexionRetour).
      ...(member.id === DEMO_PEOPLE_SEED.awa.id
        ? { lastOpenedAt: new Date(Date.now() - 24 * 3_600_000) }
        : {}),
    })),
  );
  // The same grants as an invitation accepted with that role (`grantLegacyRole`).
  await db.insert(coreRoleGrants).values(
    PEOPLE.map((member) => {
      const { template, role } = LEGACY_ROLES[member.role];
      const spaceId = template?.id === clientSpace.id ? DEMO_SPACES.client : DEMO_SPACES.product;
      return {
        organizationId,
        userId: member.id,
        scope: template ? ("space" as const) : ("organization" as const),
        scopeId: template ? spaceId : organizationId,
        role,
      };
    }),
  );
}

/** Whether the instance runs with the GitHub app, as the API reads it (`GIT_MODE=local` turns it off). */
const githubApp = () => process.env.GIT_MODE !== "local";

/** The projects, in the Product space; only the booking project is shared with the Client space. */
async function seedProject(db: Executor, organizationId: string): Promise<void> {
  for (const project of DEMO_PROJECTS) {
    await db.insert(projects).values({
      id: project.id,
      organizationId,
      spaceId: DEMO_SPACES.product,
      name: project.name,
      repoOwner: project.repoOwner,
      repoName: project.repoName,
    });
    await db.insert(projectSync).values({ projectId: project.id });
  }
  await db.insert(coreShares).values({
    organizationId,
    resourceKind: "project",
    resourceId: DEMO_PROJECT.id,
    fromSpaceId: DEMO_SPACES.product,
    toSpaceId: DEMO_SPACES.client,
    view: "client",
    createdBy: DEMO_PEOPLE_SEED.awa.id,
  });
  // Without the GitHub app (`GIT_MODE=local`) there is no installation to expire: Settings says GitHub is off, so the
  // desktop and the bell must not ask for a renewal either.
  if (!githubApp()) return;
  await db.insert(githubInstallations).values({
    organizationId,
    installationId: DEMO_GITHUB_INSTALLATION.installationId,
    accountLogin: DEMO_GITHUB_INSTALLATION.accountLogin,
    accountType: "Organization",
    installedBy: DEMO_PEOPLE_SEED.awa.id,
    // This morning, as the notification says (the bell's third notification).
    tokenExpiredAt: new Date(Date.now() - 140 * 60_000),
  });
}

/** Studio Nord: Awa is a developer there, with one project (the second row of the organization pick). */
async function seedStudioNord(db: Executor): Promise<void> {
  const nord = DEMO_STUDIO_NORD;
  await db.insert(organizations).values({
    id: nord.id,
    name: nord.name,
    slug: nord.slug,
    defaultLocale: nord.defaultLocale,
    defaultTimeZone: nord.defaultTimeZone,
    logoColor: nord.logoColor,
  });
  await createSpace(db, { id: nord.space, organizationId: nord.id, template: productSpace });
  const awa = DEMO_PEOPLE_SEED.awa;
  await db.insert(members).values({
    id: "demo-member-awa-nord",
    organizationId: nord.id,
    userId: awa.id,
    role: "dev",
  });
  await db.insert(coreRoleGrants).values({
    organizationId: nord.id,
    userId: awa.id,
    scope: "space",
    scopeId: nord.space,
    role: LEGACY_ROLES.dev.role,
  });
  await db.insert(projects).values({
    id: nord.project.id,
    organizationId: nord.id,
    spaceId: nord.space,
    name: nord.project.name,
    repoOwner: nord.project.repoOwner,
    repoName: nord.project.repoName,
  });
  await db.insert(projectSync).values({ projectId: nord.project.id });
}

type DemoNotification = {
  readonly n: number;
  readonly to: DemoPersonKey;
  readonly app: string;
  readonly path?: string;
  readonly minutesAgo: number;
  readonly read: boolean;
  readonly message: MessageRef;
  readonly detail?: MessageRef;
};

const message = messagesOf(kitMessages);

const GITHUB_EXPIRED = "kit.notification.githubExpired";

/** The bell of FinNotifications: message keys of the Kit catalog and their parameters, never sentences (KO-024). */
const DEMO_NOTIFICATIONS: readonly DemoNotification[] = [
  {
    n: 1,
    to: "awa",
    app: "settings",
    minutesAgo: 18,
    read: false,
    message: message("kit.notification.memberJoined", {
      person: DEMO_PEOPLE_SEED.lea.name,
      organization: DEMO_ORGANIZATION.name,
    }),
    detail: message("kit.notification.detail.team"),
  },
  {
    n: 2,
    to: "awa",
    app: "sync",
    minutesAgo: 55,
    read: false,
    message: message("kit.notification.syncConflict", { item: "F-003" }),
    detail: message("kit.notification.detail.sync"),
  },
  {
    n: 3,
    to: "awa",
    app: "settings",
    // Settings › GitHub, where the app is installed again.
    path: "/github",
    minutesAgo: 140,
    read: false,
    message: message(GITHUB_EXPIRED),
    detail: message("kit.notification.detail.githubExpired"),
  },
  {
    n: 4,
    to: "awa",
    app: "settings",
    minutesAgo: 60 * 26,
    read: true,
    message: message("kit.notification.memberJoined", {
      person: DEMO_PEOPLE_SEED.moussa.name,
      organization: DEMO_ORGANIZATION.name,
    }),
    detail: message("kit.notification.detail.team"),
  },
  {
    n: 5,
    to: "marie",
    app: "features",
    minutesAgo: 32,
    read: false,
    message: message("kit.notification.projectShared", {
      person: DEMO_PEOPLE_SEED.awa.name,
      project: DEMO_PROJECT.name,
    }),
    detail: message("kit.notification.detail.project"),
  },
  {
    n: 6,
    to: "marie",
    app: "settings",
    minutesAgo: 60 * 50,
    read: true,
    message: message("kit.notification.welcome", { organization: DEMO_ORGANIZATION.name }),
  },
];

/** A few notifications for Awa and Marie, dated just before the seed so the bell reads "today" and "yesterday". */
async function seedNotifications(db: Executor, organizationId: string): Promise<void> {
  const now = Date.now();
  await db.insert(coreNotifications).values(
    DEMO_NOTIFICATIONS.filter((item) => githubApp() || item.message.key !== GITHUB_EXPIRED).map(
      (item) => {
        const createdAt = new Date(now - item.minutesAgo * 60_000);
        return {
          id: `0d1e0000-0000-4000-8000-0000000001${String(item.n).padStart(2, "0")}`,
          organizationId,
          userId: DEMO_PEOPLE_SEED[item.to].id,
          projectId: DEMO_PROJECT.id,
          app: item.app,
          path: item.path ?? null,
          messageKey: item.message.key,
          messageParams: item.message.params ?? {},
          detailKey: item.detail?.key ?? null,
          detailParams: item.detail?.params ?? {},
          createdAt,
          readAt: item.read ? createdAt : null,
        };
      },
    ),
  );
}

/** Builds the demo world on an empty database; module seeds run after it. */
export async function seedWorld(db: Executor): Promise<SeedWorld> {
  const organizationId = DEMO_ORGANIZATION.id;
  await seedOrganization(db, organizationId);
  await seedProject(db, organizationId);
  await seedStudioNord(db);
  await seedNotifications(db, organizationId);
  return {
    organizationId,
    people: {
      awa: person(DEMO_PEOPLE_SEED.awa),
      moussa: person(DEMO_PEOPLE_SEED.moussa),
      karim: person(DEMO_PEOPLE_SEED.karim),
      lea: person(DEMO_PEOPLE_SEED.lea),
      marie: person(DEMO_PEOPLE_SEED.marie),
    },
    spaces: { ...DEMO_SPACES },
    project: { id: DEMO_PROJECT.id, name: DEMO_PROJECT.name },
  };
}
