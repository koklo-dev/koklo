CREATE TABLE "acceptance_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"version" text NOT NULL,
	"scenarios" integer NOT NULL,
	"named_by" text NOT NULL,
	"created_by" text,
	"opened_at" timestamp with time zone,
	"campaign_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "acceptance_proposals_named_by_check" CHECK ("acceptance_proposals"."named_by" in ('koklo', 'rules'))
);

--> statement-breakpoint
CREATE TABLE "acceptance_scenarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"feature_id" text NOT NULL,
	"criterion" integer NOT NULL,
	"scenario_id" text NOT NULL,
	"text" text NOT NULL,
	"group_id" text NOT NULL,
	"played_by" text DEFAULT 'ci' NOT NULL,
	"result" text DEFAULT 'to_play' NOT NULL,
	"commit" text,
	"run_id" uuid,
	"recorded_by" text,
	"recorded_at" timestamp with time zone,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "acceptance_scenarios_played_by_check" CHECK ("acceptance_scenarios"."played_by" in ('ci', 'team')),
	CONSTRAINT "acceptance_scenarios_result_check" CHECK ("acceptance_scenarios"."result" in ('to_play', 'passed', 'failed'))
);

--> statement-breakpoint
CREATE TABLE "acceptance_trials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"proposal_id" uuid NOT NULL,
	"campaign_id" uuid,
	"number" integer NOT NULL,
	"group_id" text NOT NULL,
	"feature_ids" jsonb NOT NULL,
	"title" text NOT NULL,
	"steps" jsonb NOT NULL,
	"expected" jsonb NOT NULL,
	"minutes" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"state" text DEFAULT 'to_do' NOT NULL,
	"played_at" timestamp with time zone,
	"played_commit" text,
	"named_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "acceptance_trials_state_check" CHECK ("acceptance_trials"."state" in ('to_do', 'works', 'returned', 'to_replay')),
	CONSTRAINT "acceptance_trials_named_by_check" CHECK ("acceptance_trials"."named_by" in ('koklo', 'rules', 'team'))
);

--> statement-breakpoint
ALTER TABLE "acceptance_proposals" ADD CONSTRAINT "acceptance_proposals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_proposals" ADD CONSTRAINT "acceptance_proposals_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_scenarios" ADD CONSTRAINT "acceptance_scenarios_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_scenarios" ADD CONSTRAINT "acceptance_scenarios_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_trials" ADD CONSTRAINT "acceptance_trials_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acceptance_trials" ADD CONSTRAINT "acceptance_trials_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "acceptance_proposals_organization_id_space_id_idx" ON "acceptance_proposals" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "acceptance_proposals_organization_id_project_id_version_idx" ON "acceptance_proposals" USING btree ("organization_id","project_id","version");
--> statement-breakpoint
CREATE INDEX "acceptance_scenarios_organization_id_space_id_idx" ON "acceptance_scenarios" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "acceptance_scenarios_organization_id_campaign_id_scenario_id_unique" ON "acceptance_scenarios" USING btree ("organization_id","campaign_id","scenario_id");
--> statement-breakpoint
CREATE INDEX "acceptance_scenarios_organization_id_campaign_id_group_id_idx" ON "acceptance_scenarios" USING btree ("organization_id","campaign_id","group_id");
--> statement-breakpoint
CREATE INDEX "acceptance_trials_organization_id_space_id_idx" ON "acceptance_trials" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "acceptance_trials_organization_id_proposal_id_number_unique" ON "acceptance_trials" USING btree ("organization_id","proposal_id","number");
--> statement-breakpoint
CREATE INDEX "acceptance_trials_organization_id_campaign_id_idx" ON "acceptance_trials" USING btree ("organization_id","campaign_id");