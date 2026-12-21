import { coreRoleGrants, type Database } from "@koklo/db";
import { asc, eq } from "drizzle-orm";

/** The scoped grants a person holds, for the tests that check what a role gives (ADR 0006). */
export async function grantsOfUser(db: Database, userId: string) {
  return db
    .select({
      scope: coreRoleGrants.scope,
      scopeId: coreRoleGrants.scopeId,
      role: coreRoleGrants.role,
    })
    .from(coreRoleGrants)
    .where(eq(coreRoleGrants.userId, userId))
    .orderBy(asc(coreRoleGrants.role));
}
