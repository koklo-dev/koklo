CREATE TABLE "spec_evolutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"entity_id" uuid NOT NULL,
	"version_id" uuid,
	"data" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"base_entity_version" integer NOT NULL,
	"committed_path" text,
	"committed_blob_sha" text,
	"committed_data" jsonb,
	"deleted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
ALTER TABLE "spec_changes" ADD COLUMN "target_version_id" uuid;--> statement-breakpoint
ALTER TABLE "spec_evolutions" ADD CONSTRAINT "spec_evolutions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spec_evolutions" ADD CONSTRAINT "spec_evolutions_entity_id_spec_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."spec_entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spec_evolutions" ADD CONSTRAINT "spec_evolutions_version_id_project_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."project_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "spec_evolutions_entity_version" ON "spec_evolutions" USING btree ("entity_id","version_id");--> statement-breakpoint
CREATE INDEX "spec_evolutions_project" ON "spec_evolutions" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "spec_changes" ADD CONSTRAINT "spec_changes_target_version_id_project_versions_id_fk" FOREIGN KEY ("target_version_id") REFERENCES "public"."project_versions"("id") ON DELETE set null ON UPDATE no action;