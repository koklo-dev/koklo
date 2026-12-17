-- Two projects on one repository (possible before this index) keep the oldest as is; each later one gets a numbered
-- name, so the unique index can be built on an existing database.
WITH ranked AS (
  SELECT "id", row_number() OVER (PARTITION BY lower("repo_owner"), lower("repo_name") ORDER BY "created_at", "id") AS "n"
  FROM "projects"
  WHERE "repo_owner" IS NOT NULL AND "repo_name" IS NOT NULL
)
UPDATE "projects" SET "repo_name" = "projects"."repo_name" || '-' || ranked."n"
FROM ranked WHERE ranked."id" = "projects"."id" AND ranked."n" > 1;
--> statement-breakpoint
CREATE UNIQUE INDEX "projects_repository_key" ON "projects" USING btree (lower("repo_owner"),lower("repo_name"));
