CREATE TABLE "acceptance_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" text NOT NULL,
	"number" integer NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"environment_name" text NOT NULL,
	"environment_url" text NOT NULL,
	"environment_note" text DEFAULT '' NOT NULL,
	"repository" text NOT NULL,
	"commit" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"groups" jsonb NOT NULL,
	"opened_by" text,
	"opened_at" timestamp with time zone NOT NULL,
	"frozen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "acceptance_campaigns_state_check" CHECK ("acceptance_campaigns"."state" in ('open', 'sent', 'signed', 'refused'))
);

--> statement-breakpoint
ALTER TABLE "acceptance_campaigns" ADD CONSTRAINT "acceptance_campaigns_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_campaigns" ADD CONSTRAINT "acceptance_campaigns_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "acceptance_campaigns_organization_id_space_id_idx" ON "acceptance_campaigns" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "acceptance_campaigns_organization_id_project_id_number_unique" ON "acceptance_campaigns" USING btree ("organization_id","project_id","number");
--> statement-breakpoint
CREATE INDEX "acceptance_campaigns_organization_id_project_id_version_idx" ON "acceptance_campaigns" USING btree ("organization_id","project_id","version");