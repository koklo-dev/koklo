ALTER TABLE "project_versions" ADD COLUMN "tag_change_id" bigint;--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "tag_state" text;--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "tag_sha" text;--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "tagged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "tag_error" text;--> statement-breakpoint
ALTER TABLE "project_versions" ADD COLUMN "hand_tag_sha" text;--> statement-breakpoint
ALTER TABLE "project_versions" ADD CONSTRAINT "project_versions_tag_state_check" CHECK ("project_versions"."tag_state" is null or "project_versions"."tag_state" in ('pending', 'set', 'failed'));