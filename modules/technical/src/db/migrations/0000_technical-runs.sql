CREATE TABLE "technical_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"requested_by" text,
	"depth" text NOT NULL,
	"instruction" text DEFAULT '' NOT NULL,
	"state" text NOT NULL,
	"total" integer,
	"written" integer DEFAULT 0 NOT NULL,
	"left_out" jsonb NOT NULL,
	"error" text,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "technical_runs_state_check" CHECK ("technical_runs"."state" in ('writing', 'done', 'failed')),
	CONSTRAINT "technical_runs_depth_check" CHECK ("technical_runs"."depth" in ('essential', 'complete'))
);

--> statement-breakpoint
ALTER TABLE "technical_runs" ADD CONSTRAINT "technical_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "technical_runs" ADD CONSTRAINT "technical_runs_space_id_core_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."core_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "technical_runs_organization_id_space_id_idx" ON "technical_runs" USING btree ("organization_id","space_id");
--> statement-breakpoint
CREATE INDEX "technical_runs_organization_id_project_id_idx" ON "technical_runs" USING btree ("organization_id","project_id");