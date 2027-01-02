ALTER TABLE "project_versions" ADD COLUMN "accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "accepted_commit" text;