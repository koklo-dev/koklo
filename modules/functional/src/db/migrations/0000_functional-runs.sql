CREATE TABLE "functional_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" text,
	"mode" text NOT NULL,
	"status" text NOT NULL,
	"instruction" text NOT NULL,
	"idea_version" integer NOT NULL,
	"locale" text NOT NULL,
	"content_locale" text NOT NULL,
	"groups" jsonb,
	"left_out" jsonb,
	"questions" jsonb,
	"answers" jsonb,
	"error_key" text,
	"conversation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "functional_runs_mode_check" CHECK ("functional_runs"."mode" in ('essential', 'questions', 'complete', 'further')),
	CONSTRAINT "functional_runs_status_check" CHECK ("functional_runs"."status" in ('queued', 'writing', 'asking', 'done', 'stopped', 'failed'))
);

--> statement-breakpoint
ALTER TABLE "functional_runs" ADD CONSTRAINT "functional_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "functional_runs" ADD CONSTRAINT "functional_runs_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "functional_runs_organization_id_space_id_idx" ON "functional_runs" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "functional_runs_organization_id_project_id_created_at_idx" ON "functional_runs" USING btree ("organization_id","project_id","created_at");