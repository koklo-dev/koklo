CREATE TABLE "acceptance_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"repository" text NOT NULL,
	"commit" text NOT NULL,
	"reported_by" text,
	"total" integer NOT NULL,
	"passed" integer NOT NULL,
	"tags" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
CREATE TABLE "acceptance_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"title" text NOT NULL,
	"words" text DEFAULT '' NOT NULL,
	"found_by" text,
	"origin" text NOT NULL,
	"trial_id" uuid,
	"scenario_id" text,
	"feature_ids" jsonb NOT NULL,
	"class" text DEFAULT 'to_classify' NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "acceptance_returns_origin_check" CHECK ("acceptance_returns"."origin" in ('trial', 'scenario', 'review')),
	CONSTRAINT "acceptance_returns_class_check" CHECK ("acceptance_returns"."class" in ('to_classify', 'blocking', 'minor', 'change'))
);

--> statement-breakpoint
ALTER TABLE "acceptance_runs" ADD CONSTRAINT "acceptance_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_runs" ADD CONSTRAINT "acceptance_runs_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_returns" ADD CONSTRAINT "acceptance_returns_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_returns" ADD CONSTRAINT "acceptance_returns_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "acceptance_runs_organization_id_space_id_idx" ON "acceptance_runs" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "acceptance_runs_organization_id_campaign_id_created_at_idx" ON "acceptance_runs" USING btree ("organization_id","campaign_id","created_at");
--> statement-breakpoint
CREATE INDEX "acceptance_returns_organization_id_space_id_idx" ON "acceptance_returns" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "acceptance_returns_organization_id_campaign_id_created_at_idx" ON "acceptance_returns" USING btree ("organization_id","campaign_id","created_at");