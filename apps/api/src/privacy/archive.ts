import {
  coreActivity,
  coreAgentConversations,
  coreAgentMessages,
  coreAgentTokens,
  coreNotifications,
  coreRoleGrants,
  coreSpaces,
  type Database,
  invitations,
  members,
  organizations,
  projectClientInvitations,
  projectCreations,
  projects,
  projectVersions,
  specChanges,
  users,
  versionDeliverables,
  versionFollows,
  versionSubmissions,
} from "@koklo/db";
import type { AnyModule, PrivacyFiles } from "@koklo/kit";
import { asc, eq } from "drizzle-orm";
import { privacyContextOf } from "./erase.ts";

/**
 * An archive of JSON files (KO-027): `{ "koklo/profile.json": …, "<module>/<organization>/<name>.json": … }`. The
 * core's files come first, then each module's, from its `privacy` handlers. Secrets (token hashes, AI keys) never go
 * in.
 */
export type Archive = Record<string, unknown>;

function addFiles(archive: Archive, folder: string, files: PrivacyFiles): void {
  for (const [name, content] of Object.entries(files)) archive[`${folder}/${name}.json`] = content;
}

/**
 * What she said to Koklo and what Koklo answered, by conversation (KO-308 gives clients their own): the texts and when,
 * never the stored tool results (they hold the project's own data, which its own files carry).
 */
async function conversationsOf(db: Database, userId: string) {
  const conversations = await db
    .select({
      id: coreAgentConversations.id,
      organizationId: coreAgentConversations.organizationId,
      projectId: coreAgentConversations.projectId,
      title: coreAgentConversations.title,
      createdAt: coreAgentConversations.createdAt,
    })
    .from(coreAgentConversations)
    .where(eq(coreAgentConversations.userId, userId))
    .orderBy(asc(coreAgentConversations.createdAt), asc(coreAgentConversations.id));
  const messages = await db
    .select({
      conversationId: coreAgentMessages.conversationId,
      role: coreAgentMessages.role,
      content: coreAgentMessages.content,
      redacted: coreAgentMessages.redacted,
      createdAt: coreAgentMessages.createdAt,
    })
    .from(coreAgentMessages)
    .innerJoin(
      coreAgentConversations,
      eq(coreAgentConversations.id, coreAgentMessages.conversationId),
    )
    .where(eq(coreAgentConversations.userId, userId))
    .orderBy(asc(coreAgentMessages.seq));
  return conversations.map((conversation) => ({
    ...conversation,
    messages: messages
      .filter((message) => message.conversationId === conversation.id)
      .map(({ conversationId: _conversation, ...message }) => message),
  }));
}

/** Everything Koklo holds about a person: her profile, memberships, actions, notifications, and each module's. */
export async function buildPersonArchive(
  db: Database,
  modules: readonly AnyModule[],
  userId: string,
): Promise<Archive> {
  const [profile] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      image: users.image,
      locale: users.locale,
      formatRegion: users.formatRegion,
      timeZone: users.timeZone,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId));
  if (!profile) throw new Error(`Person ${userId} does not exist`);
  const memberships = await db
    .select({
      organizationId: members.organizationId,
      organization: organizations.name,
      role: members.role,
      since: members.createdAt,
    })
    .from(members)
    .innerJoin(organizations, eq(organizations.id, members.organizationId))
    .where(eq(members.userId, userId));
  const archive: Archive = {
    "koklo/profile.json": profile,
    "koklo/organizations.json": memberships,
    "koklo/roles.json": await db
      .select({
        organizationId: coreRoleGrants.organizationId,
        scope: coreRoleGrants.scope,
        scopeId: coreRoleGrants.scopeId,
        role: coreRoleGrants.role,
      })
      .from(coreRoleGrants)
      .where(eq(coreRoleGrants.userId, userId)),
    "koklo/activity.json": await db
      .select({
        organizationId: coreActivity.organizationId,
        projectId: coreActivity.projectId,
        operationId: coreActivity.operationId,
        door: coreActivity.door,
        message: { key: coreActivity.messageKey, params: coreActivity.messageParams },
        occurredAt: coreActivity.occurredAt,
      })
      .from(coreActivity)
      .where(eq(coreActivity.userId, userId))
      .orderBy(asc(coreActivity.occurredAt)),
    "koklo/notifications.json": await db
      .select({
        organizationId: coreNotifications.organizationId,
        message: { key: coreNotifications.messageKey, params: coreNotifications.messageParams },
        createdAt: coreNotifications.createdAt,
        readAt: coreNotifications.readAt,
      })
      .from(coreNotifications)
      .where(eq(coreNotifications.userId, userId))
      .orderBy(asc(coreNotifications.createdAt)),
    "koklo/agent-tokens.json": await db
      .select({
        organizationId: coreAgentTokens.organizationId,
        name: coreAgentTokens.name,
        createdAt: coreAgentTokens.createdAt,
      })
      .from(coreAgentTokens)
      .where(eq(coreAgentTokens.userId, userId)),
    "koklo/conversations.json": await conversationsOf(db, userId),
    "koklo/spec-changes.json": await db
      .select({
        projectId: specChanges.projectId,
        kind: specChanges.kind,
        key: specChanges.key,
        op: specChanges.op,
        at: specChanges.createdAt,
      })
      .from(specChanges)
      .where(eq(specChanges.authorId, userId))
      .orderBy(asc(specChanges.id)),
  };
  // The deliverables the person froze or set aside, with the reason they typed (KO-407).
  const settled = await db
    .select()
    .from(versionDeliverables)
    .where(eq(versionDeliverables.changedBy, userId));
  if (settled.length > 0) archive["koklo/version-deliverables.json"] = settled;
  // The versions the person submitted to a client, with the note they wrote (KO-506).
  const submitted = await db
    .select()
    .from(versionSubmissions)
    .where(eq(versionSubmissions.submittedBy, userId));
  if (submitted.length > 0) archive["koklo/version-submissions.json"] = submitted;
  // The version the person's desktop follows in each project where she picked one (KO-603).
  const follows = await db.select().from(versionFollows).where(eq(versionFollows.userId, userId));
  if (follows.length > 0) archive["koklo/version-follows.json"] = follows;
  const person = { userId: profile.id, email: profile.email.toLowerCase(), name: profile.name };
  for (const module of modules) {
    if (!module.privacy) continue;
    for (const { organizationId } of memberships) {
      const ctx = privacyContextOf(db, module, organizationId);
      addFiles(
        archive,
        `${module.id}/${organizationId}`,
        await module.privacy.exportPerson({ person, ctx }),
      );
    }
  }
  return archive;
}

/** Everything an organization holds, for its Owner: its people, spaces, projects, log, and each module's data. */
export async function buildOrganizationArchive(
  db: Database,
  modules: readonly AnyModule[],
  organizationId: string,
): Promise<Archive> {
  const [organization] = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      createdAt: organizations.createdAt,
      defaultLocale: organizations.defaultLocale,
      defaultTimeZone: organizations.defaultTimeZone,
    })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  if (!organization) throw new Error(`Organization ${organizationId} does not exist`);
  const archive: Archive = {
    "koklo/organization.json": organization,
    "koklo/members.json": await db
      .select({
        userId: members.userId,
        name: users.name,
        email: users.email,
        role: members.role,
        since: members.createdAt,
      })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(eq(members.organizationId, organizationId)),
    "koklo/spaces.json": await db
      .select({ id: coreSpaces.id, template: coreSpaces.template, name: coreSpaces.name })
      .from(coreSpaces)
      .where(eq(coreSpaces.organizationId, organizationId)),
    "koklo/projects.json": await db
      .select({
        id: projects.id,
        name: projects.name,
        repoOwner: projects.repoOwner,
        repoName: projects.repoName,
        branch: projects.branch,
        description: projects.description,
        contentLocale: projects.contentLocale,
      })
      .from(projects)
      .where(eq(projects.organizationId, organizationId)),
    // The versions of the projects and what each did with its deliverables (KO-401).
    "koklo/project-versions.json": await db
      .select()
      .from(projectVersions)
      .where(eq(projectVersions.organizationId, organizationId)),
    "koklo/version-deliverables.json": await db
      .select()
      .from(versionDeliverables)
      .where(eq(versionDeliverables.organizationId, organizationId)),
    // The versions handed to the client, who did it and the note they wrote (KO-506).
    "koklo/version-submissions.json": await db
      .select()
      .from(versionSubmissions)
      .where(eq(versionSubmissions.organizationId, organizationId)),
    // How each project was made, with the client named in the form (KO-106).
    "koklo/project-creations.json": await db
      .select({
        projectId: projectCreations.projectId,
        mode: projectCreations.mode,
        repository: projectCreations.repository,
        spec: projectCreations.spec,
        clientName: projectCreations.clientName,
        clientEmail: projectCreations.clientEmail,
        clientCompany: projectCreations.clientCompany,
        createdBy: projectCreations.createdBy,
        createdAt: projectCreations.createdAt,
      })
      .from(projectCreations)
      .innerJoin(projects, eq(projects.id, projectCreations.projectId))
      .where(eq(projects.organizationId, organizationId)),
    // The clients invited to a project (KO-304): the name and company typed, the address and role of the invitation.
    "koklo/project-client-invitations.json": await db
      .select({
        projectId: projectClientInvitations.projectId,
        name: projectClientInvitations.name,
        email: invitations.email,
        company: projectClientInvitations.company,
        role: invitations.role,
        status: invitations.status,
        expiresAt: invitations.expiresAt,
      })
      .from(projectClientInvitations)
      .innerJoin(invitations, eq(invitations.id, projectClientInvitations.invitationId))
      .where(eq(projectClientInvitations.organizationId, organizationId))
      .orderBy(asc(invitations.createdAt)),
    "koklo/activity.json": await db
      .select({
        projectId: coreActivity.projectId,
        userId: coreActivity.userId,
        operationId: coreActivity.operationId,
        door: coreActivity.door,
        message: { key: coreActivity.messageKey, params: coreActivity.messageParams },
        occurredAt: coreActivity.occurredAt,
      })
      .from(coreActivity)
      .where(eq(coreActivity.organizationId, organizationId))
      .orderBy(asc(coreActivity.occurredAt)),
  };
  for (const module of modules) {
    if (!module.privacy) continue;
    const ctx = privacyContextOf(db, module, organizationId);
    addFiles(archive, module.id, await module.privacy.exportOrganization({ ctx }));
  }
  return archive;
}
