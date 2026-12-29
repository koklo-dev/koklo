CREATE TABLE "functional_validations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" text NOT NULL,
	"group_id" text NOT NULL,
	"user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
ALTER TABLE "functional_validations" ADD CONSTRAINT "functional_validations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "functional_validations" ADD CONSTRAINT "functional_validations_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "functional_validations_organization_id_space_id_idx" ON "functional_validations" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "functional_validations_organization_id_project_id_version_idx" ON "functional_validations" USING btree ("organization_id","project_id","version");
--> statement-breakpoint
CREATE UNIQUE INDEX "functional_validations_project_id_version_group_id_user_id_unique" ON "functional_validations" USING btree ("project_id","version","group_id","user_id");
--> statement-breakpoint
-- A validation belongs to its project and goes with it. The Kit cannot declare a reference to a core table.
ALTER TABLE "functional_validations" ADD CONSTRAINT "functional_validations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
