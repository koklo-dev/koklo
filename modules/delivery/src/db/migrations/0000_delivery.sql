CREATE TABLE "delivery_deployments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"environment_id" text NOT NULL,
	"environment_name" text NOT NULL,
	"version" text,
	"repository" text NOT NULL,
	"ref" text NOT NULL,
	"ref_kind" text NOT NULL,
	"commit" text NOT NULL,
	"source" text NOT NULL,
	"run_id" text,
	"run_attempt" integer DEFAULT 1 NOT NULL,
	"workflow" text DEFAULT '' NOT NULL,
	"run_url" text,
	"state" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"headline" text DEFAULT '' NOT NULL,
	"pull_number" integer,
	"pull_title" text,
	"merged_by" text,
	"reported_by" text,
	"health" text,
	"health_address" text,
	"health_at" timestamp with time zone,
	"failure" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_deployments_state_check" CHECK ("delivery_deployments"."state" in ('queued', 'running', 'succeeded', 'failed')),
	CONSTRAINT "delivery_deployments_source_check" CHECK ("delivery_deployments"."source" in ('github', 'report')),
	CONSTRAINT "delivery_deployments_ref_kind_check" CHECK ("delivery_deployments"."ref_kind" in ('branch', 'tag')),
	CONSTRAINT "delivery_deployments_health_check" CHECK ("delivery_deployments"."health" in ('checking', 'answers', 'silent'))
);

--> statement-breakpoint
CREATE TABLE "delivery_pull_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"repository" text NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"url" text DEFAULT '' NOT NULL,
	"base_branch" text NOT NULL,
	"head_branch" text NOT NULL,
	"head_sha" text NOT NULL,
	"release" text,
	"state" text NOT NULL,
	"changed_files" integer,
	"merged_by" text,
	"merged_at" timestamp with time zone,
	"merge_sha" text,
	"check_conclusion" text,
	"check_sha" text,
	"check_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_pull_requests_state_check" CHECK ("delivery_pull_requests"."state" in ('open', 'closed', 'merged'))
);

--> statement-breakpoint
CREATE TABLE "delivery_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"repository" text,
	"environments" jsonb NOT NULL,
	"source" text DEFAULT 'default' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

--> statement-breakpoint
ALTER TABLE "delivery_deployments" ADD CONSTRAINT "delivery_deployments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "delivery_deployments" ADD CONSTRAINT "delivery_deployments_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "delivery_pull_requests" ADD CONSTRAINT "delivery_pull_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "delivery_pull_requests" ADD CONSTRAINT "delivery_pull_requests_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "delivery_settings" ADD CONSTRAINT "delivery_settings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "delivery_settings" ADD CONSTRAINT "delivery_settings_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "delivery_deployments_organization_id_space_id_idx" ON "delivery_deployments" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_deployments_organization_id_project_id_repository_run_id_unique" ON "delivery_deployments" USING btree ("organization_id","project_id","repository","run_id");
--> statement-breakpoint
CREATE INDEX "delivery_deployments_organization_id_project_id_started_at_idx" ON "delivery_deployments" USING btree ("organization_id","project_id","started_at");
--> statement-breakpoint
CREATE INDEX "delivery_pull_requests_organization_id_space_id_idx" ON "delivery_pull_requests" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_pull_requests_organization_id_project_id_repository_number_unique" ON "delivery_pull_requests" USING btree ("organization_id","project_id","repository","number");
--> statement-breakpoint
CREATE INDEX "delivery_pull_requests_organization_id_project_id_release_idx" ON "delivery_pull_requests" USING btree ("organization_id","project_id","release");
--> statement-breakpoint
CREATE INDEX "delivery_settings_organization_id_space_id_idx" ON "delivery_settings" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_settings_organization_id_project_id_unique" ON "delivery_settings" USING btree ("organization_id","project_id");