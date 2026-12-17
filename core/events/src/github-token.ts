import { type Database, githubInstallations, members } from "@koklo/db";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { notifyPerson } from "./notify.ts";

/** The app a click on the notification opens, and where: Settings, on the GitHub section. */
export const GITHUB_TOKEN_NOTICE = { app: "settings", path: "/github" } as const;

/**
 * GitHub refused an installation's access (the token expired or the app was revoked): marks it and tells the
 * organization's Owners and Admins in their bell, once, with the way to renew it (Settings › GitHub, KO-105). The
 * worker calls it when it finds out; asking again while the installation is still marked tells nobody again. One
 * transaction: the mark and the notifications go together. Returns whether people were told.
 */
export async function markGithubTokenExpired(
  db: Database,
  installation: { organizationId: string; installationId: number },
  now: Date = new Date(),
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [marked] = await tx
      .update(githubInstallations)
      .set({ tokenExpiredAt: now })
      .where(
        and(
          eq(githubInstallations.organizationId, installation.organizationId),
          eq(githubInstallations.installationId, installation.installationId),
          isNull(githubInstallations.tokenExpiredAt),
        ),
      )
      .returning({ id: githubInstallations.id });
    if (!marked) return false;
    const managers = await tx
      .select({ userId: members.userId })
      .from(members)
      .where(
        and(
          eq(members.organizationId, installation.organizationId),
          inArray(members.role, ["owner", "admin"]),
        ),
      );
    for (const { userId } of managers) {
      await notifyPerson(tx, {
        organizationId: installation.organizationId,
        userId,
        ...GITHUB_TOKEN_NOTICE,
        message: { key: "kit.notification.githubExpired" },
        detail: { key: "kit.notification.detail.githubExpired" },
        createdAt: now,
      });
    }
    return true;
  });
}
