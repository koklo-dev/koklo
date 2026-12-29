CREATE TABLE "functional_change_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" text NOT NULL,
	"group_id" text NOT NULL,
	"feature_id" text,
	"feature_title" text,
	"user_id" text,
	"text" text NOT NULL,
	"answer" text,
	"answered_by_user_id" text,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
ALTER TABLE "functional_change_requests" ADD CONSTRAINT "functional_change_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "functional_change_requests" ADD CONSTRAINT "functional_change_requests_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "functional_change_requests_organization_id_space_id_idx" ON "functional_change_requests" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "functional_change_requests_organization_id_project_id_version_group_id_idx" ON "functional_change_requests" USING btree ("organization_id","project_id","version","group_id");
--> statement-breakpoint
-- A change request belongs to its project and goes with it. The Kit cannot declare a reference to a core table.
ALTER TABLE "functional_change_requests" ADD CONSTRAINT "functional_change_requests_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
