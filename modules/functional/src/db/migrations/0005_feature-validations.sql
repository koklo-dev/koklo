CREATE TABLE "functional_feature_validations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" text NOT NULL,
	"feature_id" text NOT NULL,
	"group_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
ALTER TABLE "functional_feature_validations" ADD CONSTRAINT "functional_feature_validations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "functional_feature_validations" ADD CONSTRAINT "functional_feature_validations_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "functional_feature_validations_organization_id_space_id_idx" ON "functional_feature_validations" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "functional_feature_validations_organization_id_project_id_feature_id_idx" ON "functional_feature_validations" USING btree ("organization_id","project_id","feature_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "functional_feature_validations_project_id_version_feature_id_fingerprint_unique" ON "functional_feature_validations" USING btree ("project_id","version","feature_id","fingerprint");
--> statement-breakpoint
-- A validation belongs to its project and goes with it. The Kit cannot declare a reference to a core table.
ALTER TABLE "functional_feature_validations" ADD CONSTRAINT "functional_feature_validations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
