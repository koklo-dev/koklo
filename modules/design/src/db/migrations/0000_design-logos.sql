CREATE TABLE "design_logos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"logo" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_logos_project_id_unique" UNIQUE("project_id")
);

--> statement-breakpoint
ALTER TABLE "design_logos" ADD CONSTRAINT "design_logos_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "design_logos" ADD CONSTRAINT "design_logos_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "design_logos_organization_id_space_id_idx" ON "design_logos" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "design_logos_organization_id_project_id_idx" ON "design_logos" USING btree ("organization_id","project_id");