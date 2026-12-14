import type { Role } from "@koklo/contract";
import {
  coreNotifications,
  coreRoleGrants,
  coreShares,
  type Executor,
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

/** The booking project, in the Product space, shared with the Client space. */
async function seedProject(db: Executor, organizationId: string): Promise<void> {
  await db.insert(projects).values({
    id: DEMO_PROJECT.id,
    organizationId,
    spaceId: DEMO_SPACES.product,
    name: DEMO_PROJECT.name,
    repoOwner: DEMO_PROJECT.repoOwner,
    repoName: DEMO_PROJECT.repoName,
  });
  await db.insert(projectSync).values({ projectId: DEMO_PROJECT.id });
  await db.insert(coreShares).values({
    organizationId,
    resourceKind: "project",
    resourceId: DEMO_PROJECT.id,
    fromSpaceId: DEMO_SPACES.product,
    toSpaceId: DEMO_SPACES.client,
    view: "client",
    createdBy: DEMO_PEOPLE_SEED.awa.id,
  });
}

type DemoNotification = {
  readonly n: number;
  readonly to: DemoPersonKey;
  readonly app: string;
  readonly minutesAgo: number;
  readonly read: boolean;
  readonly message: { key: string; params?: Record<string, string> };
  readonly detail?: { key: string; params?: Record<string, string> };
};

/** The bell of FinNotifications: message keys of the web catalog and their parameters, never sentences (KO-024). */
const DEMO_NOTIFICATIONS: readonly DemoNotification[] = [
  {
    n: 1,
    to: "awa",
    app: "settings",
    minutesAgo: 18,
    read: false,
    message: {
      key: "web.notification.memberJoined",
      params: { person: DEMO_PEOPLE_SEED.lea.name, organization: DEMO_ORGANIZATION.name },
    },
    detail: { key: "web.notification.detail.team" },
  },
  {
    n: 2,
    to: "awa",
    app: "sync",
    minutesAgo: 55,
    read: false,
    message: { key: "web.notification.syncConflict", params: { item: "F-003" } },
    detail: { key: "web.notification.detail.sync" },
  },
  {
    n: 3,
    to: "awa",
    app: "settings",
    minutesAgo: 140,
    read: false,
    message: { key: "web.notification.githubExpired" },
    detail: { key: "web.notification.detail.githubExpired" },
  },
  {
    n: 4,
    to: "awa",
    app: "settings",
    minutesAgo: 60 * 26,
    read: true,
    message: {
      key: "web.notification.memberJoined",
      params: { person: DEMO_PEOPLE_SEED.moussa.name, organization: DEMO_ORGANIZATION.name },
    },
    detail: { key: "web.notification.detail.team" },
  },
  {
    n: 5,
    to: "marie",
    app: "features",
    minutesAgo: 32,
    read: false,
    message: {
      key: "web.notification.projectShared",
      params: { person: DEMO_PEOPLE_SEED.awa.name, project: DEMO_PROJECT.name },
    },
    detail: { key: "web.notification.detail.project" },
  },
  {
    n: 6,
    to: "marie",
    app: "settings",
    minutesAgo: 60 * 50,
    read: true,
    message: { key: "web.notification.welcome", params: { organization: DEMO_ORGANIZATION.name } },
  },
];

/** A few notifications for Awa and Marie, dated just before the seed so the bell reads "today" and "yesterday". */
async function seedNotifications(db: Executor, organizationId: string): Promise<void> {
  const now = Date.now();
  await db.insert(coreNotifications).values(
    DEMO_NOTIFICATIONS.map((item) => {
      const createdAt = new Date(now - item.minutesAgo * 60_000);
      return {
        id: `0d1e0000-0000-4000-8000-0000000001${String(item.n).padStart(2, "0")}`,
        organizationId,
        userId: DEMO_PEOPLE_SEED[item.to].id,
        projectId: DEMO_PROJECT.id,
        app: item.app,
        messageKey: item.message.key,
        messageParams: item.message.params ?? {},
        detailKey: item.detail?.key ?? null,
        detailParams: item.detail?.params ?? {},
        createdAt,
        readAt: item.read ? createdAt : null,
      };
    }),
  );
}

/** Builds the demo world on an empty database; module seeds run after it. */
export async function seedWorld(db: Executor): Promise<SeedWorld> {
  const organizationId = DEMO_ORGANIZATION.id;
  await seedOrganization(db, organizationId);
  await seedProject(db, organizationId);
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
